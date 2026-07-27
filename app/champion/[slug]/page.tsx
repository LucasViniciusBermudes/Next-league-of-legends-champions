// ----------------------------------------------------------------
// Página de detalhe de um campeão (/champion/[slug]). Combina 3
// fontes de dados:
//   1. Supabase — só riot_id, tip e roles (o resto do banco já foi
//      resolvido na home; aqui só precisamos do essencial).
//   2. Data Dragon — nome, título, lore, habilidades, skins.
//   3. Community Dragon — atributos de playstyle, splash centralizada
//      e cores de chroma (a Data Dragon não tem nenhum dos três).
// Pré-renderizada em build (generateStaticParams) e revalidada 1x
// por dia (constante `revalidate` abaixo).
// ----------------------------------------------------------------

import { createClient } from '@supabase/supabase-js'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import SkinCarousel from './SkinCarousel'
import AbilitiesList from './AbilitiesList'
import { splashPosition } from './splash-position'

// A página se revalida 1x por dia (a Data Dragon muda a cada patch).
export const revalidate = 86400

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// ----------------------------------------------------------------
// Tipos (parciais) do champion/{id}.json da Data Dragon
// ----------------------------------------------------------------

type DDImage = { full: string }
type DDSpell = {
  id: string
  name: string
  description: string
  cooldownBurn: string
  costBurn: string
  image: DDImage
}
type DDPassive = { name: string; description: string; image: DDImage }
type DDSkin = { id: string; num: number; name: string; parentSkin?: number }
type DDChampion = {
  key: string // id numérico do campeão, usado na URL da Community Dragon
  name: string
  title: string
  lore: string
  tags: string[]
  passive: DDPassive
  spells: DDSpell[]
  skins: DDSkin[]
}

// Cada chroma tem 1–2 cores em hex (vem da Community Dragon, não da DDragon)
type Chroma = { id: number; name: string; colors: string[] }
// Ratings de estilo de jogo (Community Dragon, escala 0–3). Preenchido pra
// todos os campeões — ao contrário do `info` da DDragon, que às vezes é 0.
type Playstyle = {
  damage: number
  durability: number
  crowdControl: number
  mobility: number
  utility: number
}
type Skin = {
  num: number
  name: string
  splash: string
  chromas: Chroma[]
}

const SPELL_KEYS = ['Q', 'W', 'E', 'R'] // ordem fixa dos spells no array da Data Dragon

// tag em inglês da Data Dragon -> rótulo em português exibido na tela
const CLASS_LABELS: Record<string, string> = {
  Assassin: 'Assassino',
  Fighter: 'Guerreiro',
  Mage: 'Mago',
  Marksman: 'Atirador',
  Support: 'Suporte',
  Tank: 'Tanque',
}

// Descrições da Riot vêm com HTML (<br>, <font>, etc). Deixa texto puro.
function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// ----------------------------------------------------------------
// Busca: slug -> riot_id (banco) -> detalhe completo (Data Dragon)
// ----------------------------------------------------------------

async function getChampion(slug: string) {
  // Só busca o essencial no banco: o riot_id (pra achar na Data Dragon) e
  // o conteúdo próprio (dica + rotas) que a Riot não tem.
  const { data: row } = await supabase
    .from('champions')
    .select('riot_id, name, tips(tip), champion_roles(role, position)')
    .eq('slug', slug)
    .single()

  if (!row) return null

  const tip = (row.tips as { tip: string }[] | null)?.[0]?.tip ?? null
  const roles = (
    (row.champion_roles ?? []) as { role: string; position: number }[]
  )
    .sort((a, b) => a.position - b.position)
    .map((r) => r.role)

  // Versão mais recente da Data Dragon (pra montar as URLs de imagem).
  const versionsRes = await fetch(
    'https://ddragon.leagueoflegends.com/api/versions.json',
    { next: { revalidate: 86400 } }
  )
  const versions: string[] = await versionsRes.json()
  const version = versions[0]

  // Detalhe completo do campeão (habilidades, lore, skins) nessa versão.
  const detailRes = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion/${row.riot_id}.json`,
    { next: { revalidate: 86400 } }
  )
  if (!detailRes.ok) return null

  const json = await detailRes.json()
  const champ: DDChampion = json.data[row.riot_id]

  // Cores dos chromas E os ratings de estilo de jogo vêm da Community Dragon
  // (a DDragon não traz cor de chroma, e seu `info` às vezes é tudo 0).
  // Uma única requisição serve pros dois.
  const chromasBySkinId: Record<number, Chroma[]> = {}
  let playstyle: Playstyle | null = null
  let centeredSplash: string | null = null
  try {
    const cdRes = await fetch(
      `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champions/${champ.key}.json`,
      { next: { revalidate: 86400 } }
    )
    if (cdRes.ok) {
      const cd = await cdRes.json()
      const p = cd.playstyleInfo
      if (p) {
        playstyle = {
          damage: p.damage ?? 0,
          durability: p.durability ?? 0,
          crowdControl: p.crowdControl ?? 0,
          mobility: p.mobility ?? 0,
          utility: p.utility ?? 0,
        }
      }
      // Splash CENTRALIZADO da skin base: versão enquadrada pela própria
      // Riot pro campeão ficar no quadro (a que o cliente do jogo usa).
      // O splashPath vem como "/lol-game-data/assets/v1/champion-splashes/..."
      // e vira URL trocando o prefixo pelo da Community Dragon (minúsculo).
      const baseSkin =
        (cd.skins ?? []).find((s: { isBase?: boolean }) => s.isBase === true) ??
        (cd.skins ?? [])[0]
      if (baseSkin?.splashPath) {
        centeredSplash =
          'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/' +
          String(baseSkin.splashPath)
            .replace(/^\/lol-game-data\/assets\//i, '')
            .toLowerCase()
      }
      for (const s of cd.skins ?? []) {
        if (Array.isArray(s.chromas) && s.chromas.length > 0) {
          chromasBySkinId[s.id] = s.chromas
            .map((ch: { id: number; name: string; colors?: string[] }) => ({
              id: ch.id,
              name: ch.name,
              colors: Array.isArray(ch.colors) ? ch.colors : [],
            }))
            .filter((ch: Chroma) => ch.colors.length > 0)
        }
      }
    }
  } catch {
    // Community Dragon indisponível: sem chromas e sem atributos.
  }

  // Skins de verdade (sem as entradas que são chromas disfarçados de skin,
  // marcadas com parentSkin), já com splash e chromas prontos.
  const skins: Skin[] = champ.skins
    .filter((s) => s.parentSkin === undefined)
    .map((s) => ({
      num: s.num,
      name: s.name === 'default' ? champ.name : s.name,
      splash: `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${row.riot_id}_${s.num}.jpg`,
      chromas: chromasBySkinId[Number(s.id)] ?? [],
    }))

  return {
    champ,
    version,
    riotId: row.riot_id as string,
    skins,
    playstyle,
    centeredSplash,
    tip,
    roles,
  }
}

// ----------------------------------------------------------------
// Metadata (título da aba + SEO)
// ----------------------------------------------------------------

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  // Só precisa do nome aqui — não vale a pena buscar tudo (habilidades,
  // skins etc) só pra gerar o <title>.
  const { data: row } = await supabase
    .from('champions')
    .select('name')
    .eq('slug', slug)
    .single()

  if (!row) return { title: 'Campeão não encontrado' }
  return {
    title: `${row.name} · LoL Champions`,
    description: `Atributos, habilidades e skins de ${row.name}.`,
  }
}

// Pré-gera uma página estática pra cada campeão no build.
export async function generateStaticParams() {
  const { data } = await supabase.from('champions').select('slug')
  return (data ?? []).map((c) => ({ slug: c.slug as string }))
}

// ----------------------------------------------------------------
// Barrinha de atributo (0–10)
// ----------------------------------------------------------------

// Uma linha "rótulo + barra preenchida + número", usada nos atributos
// de playstyle (dano, resistência, etc). `max` é 3 pra esses (escala da
// Community Dragon), mas o default de 10 fica disponível se precisar.
function StatBar({
  label,
  value,
  max = 10,
}: {
  label: string
  value: number
  max?: number
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-sm text-white/70">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-amber-400"
          style={{ width: `${Math.min(value / max, 1) * 100}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-sm tabular-nums text-white/50">
        {value}/{max}
      </span>
    </div>
  )
}

// ----------------------------------------------------------------
// Página
// ----------------------------------------------------------------

export default async function ChampionPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const result = await getChampion(slug)

  if (!result) notFound() // slug inexistente ou Data Dragon fora do ar
  const {
    champ,
    version,
    riotId,
    skins,
    playstyle,
    centeredSplash,
    tip,
    roles,
  } = result

  // Mesmas chaves salvas no banco (ver check constraint de champion_roles)
  const ROLE_LABELS: Record<string, string> = {
    top: 'Top',
    jungle: 'Jungle',
    mid: 'Mid',
    bot: 'ADC',
    suporte: 'Suporte',
  }

  // URL base do preview de cada habilidade (mesmo CDN do modal), SEM extensão
  // — o AbilitiesList tenta .webm e cai pra .mp4.
  const key4 = String(champ.key).padStart(4, '0')
  const abilityVideo = (slot: string) =>
    `https://d28xe8vt774jo5.cloudfront.net/champion-abilities/${key4}/ability_${key4}_${slot}1`

  // Normaliza passiva + Q/W/E/R num único array, no mesmo formato que o
  // AbilitiesList espera (é o mesmo shape do ChampionModal).
  const abilities = [
    {
      key: 'P',
      name: champ.passive.name,
      description: stripHtml(champ.passive.description),
      icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/passive/${champ.passive.image.full}`,
      video: abilityVideo('P'),
    },
    ...champ.spells.map((s, i) => ({
      key: SPELL_KEYS[i] ?? '?',
      name: s.name,
      description: stripHtml(s.description),
      icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/spell/${s.image.full}`,
      video: abilityVideo(SPELL_KEYS[i] ?? '?'),
    })),
  ]

  return (
    <main className="flex flex-col gap-8 pb-16">
      {/* Cabeçalho: splash full-width (sem caixa) com os textos por cima */}
      <header className="relative">
        <img
          src={
            centeredSplash ??
            `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${riotId}_0.jpg`
          }
          alt={champ.name}
          className="h-72 w-full object-cover md:h-96"
          style={{ objectPosition: splashPosition(riotId) }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-neutral-900 via-neutral-900/40 to-transparent" />

        {/* Voltar, sobre a imagem */}
        <div className="absolute inset-x-0 top-0 mx-auto w-full max-w-5xl px-4 py-4">
          <Link
            href="/"
            className="inline-block rounded-md bg-black/40 px-2 py-1 text-sm text-white/80 backdrop-blur-sm transition-colors hover:text-white"
          >
            ← Voltar
          </Link>
        </div>

        {/* Nome / título / classes, alinhados ao conteúdo de baixo */}
        <div className="absolute inset-x-0 bottom-0">
          <div className="mx-auto w-full max-w-5xl px-4 pb-6">
            <h1 className="text-3xl font-bold md:text-4xl">{champ.name}</h1>
            <p className="mt-1 text-white/70 capitalize">{champ.title}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {/* Rotas primeiro (a principal em destaque âmbar), depois as
                  classes (Assassino, Mago, etc — sempre no mesmo tom) */}
              {roles.map((role, i) => (
                <span
                  key={role}
                  title={i === 0 ? 'Rota principal' : undefined}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    i === 0
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                      : 'border-amber-400/30 bg-black/30 text-amber-200/70'
                  }`}
                >
                  {ROLE_LABELS[role] ?? role}
                </span>
              ))}
              {champ.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-white/20 bg-black/30 px-2.5 py-0.5 text-xs text-white/80"
                >
                  {CLASS_LABELS[tag] ?? tag}
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Conteúdo centralizado (o hero acima fica full-width) */}
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4">
        {/* Atributos (estilo de jogo, escala 0–3, via Community Dragon).
          Se a Community Dragon não responder, a seção some. */}
        {playstyle && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Atributos</h2>
            <div className="flex flex-col gap-2.5">
              <StatBar label="Dano" value={playstyle.damage} max={3} />
              <StatBar
                label="Resistência"
                value={playstyle.durability}
                max={3}
              />
              <StatBar
                label="Controle de grupo"
                value={playstyle.crowdControl}
                max={3}
              />
              <StatBar label="Mobilidade" value={playstyle.mobility} max={3} />
              <StatBar label="Utilidade" value={playstyle.utility} max={3} />
            </div>
          </section>
        )}

        {/* Lore completa */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">História</h2>
          <p className="text-sm leading-relaxed text-white/70">
            {stripHtml(champ.lore)}
          </p>
        </section>

        {/* Dica prática (conteúdo próprio, vem da tabela tips do Supabase) */}
        {tip && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Dica prática</h2>
            <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 px-4 py-3">
              <p className="text-sm leading-relaxed text-white/85">{tip}</p>
            </div>
          </section>
        )}

        {/* Habilidades (clicar no ícone abre um balão com o vídeo) */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Habilidades</h2>
          <AbilitiesList abilities={abilities} />
        </section>

        {/* Skins (carrossel; skins com chroma mostram bolinhas coloridas) */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">
            Skins{' '}
            <span className="font-normal text-white/40">({skins.length})</span>
          </h2>
          <SkinCarousel skins={skins} />
        </section>
      </div>
    </main>
  )
}
