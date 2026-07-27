'use client'

// ----------------------------------------------------------------
// Modal de detalhes de um campeão, aberto ao clicar num card (tanto
// na grade geral quanto na tira de rotação gratuita). Splash grande
// à esquerda, infos + habilidades à direita. Clicar numa habilidade
// abre um balão flutuante (via portal) com vídeo de preview.
//
// `name`, `slug`, `tip` e `roles` chegam prontos por prop (vêm do
// Supabase, buscados na página que abriu o modal). Todo o resto —
// título, descrição, habilidades, splash — é buscado aqui mesmo,
// direto da Data Dragon, quando o modal monta.
// ----------------------------------------------------------------

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'

type Props = {
  name: string
  slug: string
  riotId: string
  version: string
  tip?: string | null // dica prática (conteúdo próprio, vem do Supabase)
  roles?: string[] // rotas em ordem (0 = principal), ex: ['top', 'mid']
  onClose: () => void
}

// Rótulos de exibição das rotas (chaves = valores salvos no banco)
const ROLE_LABELS: Record<string, string> = {
  top: 'Top',
  jungle: 'Jungle',
  mid: 'Mid',
  bot: 'ADC',
  suporte: 'Suporte',
}

// Primeira frase da dica — o "resumo" exibido no modal.
// A versão completa fica na página do campeão.
function tipSummary(tip: string): string {
  const match = tip.match(/^.+?[.!?](\s|$)/) // até o 1º ./!/?, com o espaço depois
  return match ? match[0].trim() : tip // sem pontuação encontrada: usa a dica inteira
}

// Estrutura (parcial) do champion/{id}.json da Data Dragon — só os
// campos que este componente de fato usa.
type DDImage = { full: string } // nome do arquivo do ícone (ex: "Ahri_Q.png")
type DDSpell = {
  id: string
  name: string
  description: string
  cooldownBurn: string // recarga já formatada como texto (ex: "8/7/6/5/4")
  costBurn: string // custo de mana/energia, idem
  image: DDImage
}
type DDPassive = { name: string; description: string; image: DDImage }
type DDChampion = {
  key: string // id numérico do campeão (ex: "42"), usado na URL do vídeo
  name: string
  title: string
  blurb: string // resumo curto do campeão (1-2 frases)
  info: { difficulty: number } // dificuldade "crua" da Riot (0-10), ver difficultyLevel()
  passive: DDPassive
  spells: DDSpell[] // sempre 4, na ordem Q/W/E/R
}

// Habilidade já normalizada (passiva + Q/W/E/R num formato único) pra
// renderizar a lista de ícones e o balão de preview.
type Ability = {
  key: string // P, Q, W, E, R
  name: string
  description: string
  icon: string
  video: string // URL base do preview, SEM extensão (.webm/.mp4 na hora de exibir)
  cooldown?: string
  cost?: string
}

const SPELL_KEYS = ['Q', 'W', 'E', 'R'] // ordem fixa dos spells no array da Data Dragon

// Rótulos da dificuldade "normalizada" (1-3), a mesma escala usada no
// ChampionGrid e no seed.ts.
const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Fácil',
  2: 'Médio',
  3: 'Difícil',
}

// Mesmo mapeamento usado no seed.ts, pra bater com o rótulo do grid.
function difficultyLevel(value: number): number {
  if (value <= 3) return 1
  if (value <= 6) return 2
  return 3
}

// Descrições da Riot vêm com HTML (<br>, <font>, etc). Deixa texto puro.
function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, ' ') // quebra de linha -> espaço
    .replace(/<[^>]+>/g, '') // qualquer outra tag -> remove
    .replace(/\s+/g, ' ') // colapsa espaços múltiplos que isso deixa
    .trim()
}

export default function ChampionModal({
  name,
  slug,
  riotId,
  version,
  tip,
  roles,
  onClose,
}: Props) {
  const [champ, setChamp] = useState<DDChampion | null>(null) // detalhe cru da Data Dragon
  const [abilities, setAbilities] = useState<Ability[]>([]) // já normalizado (P + Q/W/E/R)
  const [selected, setSelected] = useState<number | null>(null) // toggle por clique
  const [bubble, setBubble] = useState<{
    x: number
    top: number
    arrow: number
    place: 'above' | 'below'
    maxH: number
  } | null>(null) // posição calculada do balão de preview (null = balão fechado)
  const [loading, setLoading] = useState(true) // buscando o champion/{id}.json
  const [error, setError] = useState(false) // fetch da Data Dragon falhou
  const [mounted, setMounted] = useState(false) // já rodou no cliente? (ver comentário abaixo)
  const [videoFailed, setVideoFailed] = useState(false) // vídeo da habilidade ativa não carregou
  const [videoExt, setVideoExt] = useState<'webm' | 'mp4'>('webm') // formato atual tentado
  const [splashFailed, setSplashFailed] = useState(false) // splash centralizado não carregou

  const iconRefs = useRef<(HTMLButtonElement | null)[]>([]) // 1 ref por ícone de habilidade, pra medir posição

  // createPortal só pode rodar no cliente (precisa de document.body) — em
  // SSR/primeira renderização isso ainda não existe, por isso o balão só
  // é montado depois desse efeito confirmar que já estamos no navegador.
  useEffect(() => setMounted(true), [])

  // Fecha com Esc (o clique fora continua funcionando pelo onClick do overlay).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Busca o detalhe completo do campeão na Data Dragon sempre que o modal
  // abre (ou troca de campeão/versão) — é daqui que vêm título, resuminho,
  // e as habilidades com ícone/vídeo/descrição.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(false)
    setSplashFailed(false)

    fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion/${riotId}.json`
    )
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return
        const c: DDChampion = json.data[riotId]
        setChamp(c)

        // key numérica preenchida com zeros (ex: "42" -> "0042") pra montar
        // a URL do vídeo no CDN da Riot. Sem extensão: alguns campeões só têm
        // .webm, outros só .mp4 — a extensão é escolhida na hora de exibir,
        // com fallback de um pro outro.
        const key4 = String(c.key).padStart(4, '0')
        const videoUrl = (slot: string) =>
          `https://d28xe8vt774jo5.cloudfront.net/champion-abilities/${key4}/ability_${key4}_${slot}1`

        setAbilities([
          {
            key: 'P',
            name: c.passive.name,
            description: stripHtml(c.passive.description),
            icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/passive/${c.passive.image.full}`,
            video: videoUrl('P'),
          },
          ...c.spells.map((s, i) => ({
            key: SPELL_KEYS[i] ?? '?',
            name: s.name,
            description: stripHtml(s.description),
            icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/spell/${s.image.full}`,
            video: videoUrl(SPELL_KEYS[i] ?? '?'),
            cooldown: s.cooldownBurn,
            cost: s.costBurn,
          })),
        ])
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false))

    // Evita "setState depois de desmontado" se o modal fechar (ou trocar de
    // campeão) antes do fetch anterior terminar.
    return () => {
      cancelled = true
    }
  }, [riotId, version])

  const difficulty = champ ? difficultyLevel(champ.info.difficulty) : null
  const active = selected // só um alias mais curto pra usar embaixo
  const current = active !== null ? abilities[active] : null // habilidade exibida no balão

  // Posiciona o balão perto do ícone ativo, cabendo na tela: embaixo se houver
  // espaço, senão em cima; sempre com altura máxima + rolagem interna.
  useEffect(() => {
    setVideoFailed(false) // nova habilidade selecionada: tenta o vídeo de novo
    setVideoExt('webm') // sempre começa tentando .webm
    if (active === null) {
      setBubble(null)
      return
    }
    const el = iconRefs.current[active]
    if (!el) return
    const r = el.getBoundingClientRect()
    const margin = 12 // respiro mínimo até a borda da tela
    const gap = 10 // espaço entre o ícone e o balão
    const boxW = Math.min(640, window.innerWidth - margin * 2) // w-[40rem] = 640px
    const iconCenter = r.left + r.width / 2
    // Centraliza o balão no ícone, mas sem deixar ele vazar pra fora da tela.
    const x = Math.min(
      Math.max(iconCenter, boxW / 2 + margin),
      window.innerWidth - boxW / 2 - margin
    )

    const spaceBelow = window.innerHeight - r.bottom - gap - margin
    const spaceAbove = r.top - gap - margin
    // Prefere embaixo se sobrar espaço razoável (240px) ou se tiver mais
    // espaço embaixo do que em cima; senão, vira pra cima.
    const place: 'above' | 'below' =
      spaceBelow >= 240 || spaceBelow >= spaceAbove ? 'below' : 'above'

    setBubble({
      x,
      arrow: iconCenter - (x - boxW / 2), // posição da setinha relativa ao balão (não à tela)
      place,
      top: place === 'below' ? r.bottom + gap : r.top - gap,
      maxH: Math.max(140, place === 'below' ? spaceBelow : spaceAbove),
    })
  }, [active])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose} // clique no overlay (fora do card) fecha o modal
    >
      <div
        className="bg-neutral-900 border border-white/10 rounded-lg max-w-8/10 w-full max-h-8/10 h-full relative overflow-hidden flex flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()} // impede que o clique DENTRO do card feche o modal
      >
        {/* ----------------------------------------------------------------
            Coluna da ESQUERDA: só a imagem.
            Usa o splash CENTRALIZADO da Riot (enquadrado pro campeão ficar
            no quadro) assim que o fetch traz a key numérica; até lá — ou se
            a Community Dragon falhar — mostra o splash normal da DDragon.
            Pra dar um espaço da imagem à esquerda (ou em volta), adicione
            padding NESTA div — ex: "pl-8", "p-6", "pl-12 py-8" etc.
            O object-cover se ajusta ao espaço que sobrar.
           ---------------------------------------------------------------- */}
        <div className="w-full h-2/5 shrink-0 md:h-full md:w-1/2">
          <img
            src={
              champ && !splashFailed
                ? `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-splashes/${champ.key}/${champ.key}000.jpg`
                : `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${riotId}_0.jpg`
            }
            alt={name}
            onError={() => setSplashFailed(true)}
            className="w-full h-full object-cover rounded-md"
            style={{ objectPosition: '50% 20%' }}
          />
        </div>

        <button
          onClick={onClose}
          className="absolute top-3 right-3 text-white/80 hover:text-white cursor-pointer z-10"
          aria-label="Fechar"
        >
          ✕
        </button>

        {/* ----------------------------------------------------------------
            Coluna da DIREITA: as infos.
           ---------------------------------------------------------------- */}
        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-6 flex flex-col gap-4">
          {/* Nome + título + dificuldade */}
          <div>
            <h3 className="text-2xl font-semibold leading-tight">{name}</h3>
            {champ?.title && (
              <p className="text-sm text-white/50 capitalize">{champ.title}</p>
            )}
            {/* Tags de rota: a primeira (i === 0) é a principal, destacada
                em âmbar; as demais ficam num cinza mais discreto */}
            {roles && roles.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {roles.map((role, i) => (
                  <span
                    key={role}
                    title={i === 0 ? 'Rota principal' : undefined}
                    className={`rounded-full border px-2 py-0.5 text-[11px] ${
                      i === 0
                        ? 'border-amber-400/50 bg-amber-400/10 text-amber-300'
                        : 'border-white/20 text-white/60'
                    }`}
                  >
                    {ROLE_LABELS[role] ?? role}
                  </span>
                ))}
              </div>
            )}
            {/* Dificuldade: 1 a 3 bolinhas preenchidas (das 3 possíveis) */}
            {difficulty !== null && (
              <span
                className="mt-2 inline-flex items-center gap-2 cursor-help"
                title={DIFFICULTY_LABELS[difficulty]}
              >
                <span className="text-xs text-white/50">Dificuldade</span>
                <span
                  className="flex gap-1"
                  aria-label={DIFFICULTY_LABELS[difficulty]}
                >
                  {[1, 2, 3].map((n) => (
                    <span
                      key={n}
                      className={`h-1.5 w-5 rounded-full ${
                        n <= difficulty ? 'bg-amber-400' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </span>
              </span>
            )}
          </div>

          {/* Resuminho */}
          {champ?.blurb && (
            <p className="text-sm text-white/70 leading-relaxed">
              {stripHtml(champ.blurb)}
            </p>
          )}

          {/* Dica prática (resumo — a completa fica na página do campeão) */}
          {tip && (
            <div className="rounded-md border border-amber-400/25 bg-amber-400/5 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-400/80">
                Dica rápida
              </p>
              <p className="mt-1 text-sm leading-relaxed text-white/80">
                {tipSummary(tip)}
              </p>
            </div>
          )}

          {/* Habilidades: P + Q/W/E/R como fileira de ícones clicáveis */}
          <div>
            <h4 className="text-sm font-semibold text-white/60 mb-2">
              Habilidades
              <span className="ml-2 font-normal text-white/40">
                (clique pra ver)
              </span>
            </h4>

            {loading && <p className="text-sm text-white/50">Carregando...</p>}
            {error && (
              <p className="text-sm text-red-400">
                Não foi possível carregar as habilidades.
              </p>
            )}

            {abilities.length > 0 && (
              <div className="flex gap-2">
                {abilities.map((ab, i) => (
                  <button
                    key={ab.key}
                    ref={(el) => {
                      iconRefs.current[i] = el // guarda a ref pra medir posição no useEffect
                    }}
                    onClick={() =>
                      setSelected((prev) => (prev === i ? null : i)) // clicar de novo fecha
                    }
                    title={ab.name}
                    className={`relative shrink-0 rounded border transition-colors ${
                      i === active
                        ? 'border-amber-400'
                        : 'border-white/20 hover:border-white/50'
                    }`}
                  >
                    <img
                      src={ab.icon}
                      alt={ab.name}
                      className="w-11 h-11 rounded-[3px]"
                    />
                    {/* Selo com a tecla (P/Q/W/E/R) no canto do ícone */}
                    <span className="absolute -bottom-1 -right-1 text-[10px] font-bold leading-none px-1 py-0.5 rounded bg-neutral-900 border border-white/20">
                      {ab.key}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Botão no fim da coluna de infos: mt-auto empurra pro fundo,
              self-end encosta à direita = canto inferior direito do dialog. */}
          <Link
            href={`/champion/${slug}`}
            className="mt-auto self-end inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-sm font-medium text-amber-300 transition-colors hover:bg-amber-400/20"
          >
            Saber mais sobre {name} →
          </Link>
        </div>
      </div>

      {/* Balão flutuante (portal), ancorado abaixo do ícone ativo */}
      {mounted &&
        current &&
        bubble &&
        createPortal(
          <div
            className={`fixed z-[60] w-[40rem] max-w-[90vw] -translate-x-1/2 pointer-events-none ${
              bubble.place === 'above' ? '-translate-y-full' : ''
            }`}
            style={{ left: bubble.x, top: bubble.top }}
          >
            <div className="relative">
              {/* Setinha apontando pro ícone (pra cima ou pra baixo) */}
              <div
                className={`absolute h-3 w-3 rotate-45 bg-neutral-950/95 -translate-x-1/2 ${
                  bubble.place === 'below'
                    ? '-top-1.5 border-l border-t'
                    : '-bottom-1.5 border-r border-b'
                } border-white/10`}
                style={{ left: bubble.arrow }}
              />
              <div
                className="overflow-y-auto pointer-events-auto rounded-md border border-white/10 bg-neutral-950/95 backdrop-blur-sm p-3 shadow-xl shadow-black/60"
                style={{ maxHeight: bubble.maxH }}
              >
                <div className="flex gap-3">
                  {/* Esquerda: preview em vídeo. O wrapper estica até a altura
                      da coluna de texto (self-stretch); o vídeo preenche esse
                      espaço com object-cover, então as duas colunas têm sempre
                      a mesma altura. Se não carregar, o onError esconde tudo. */}
                  {!videoFailed && (
                    <div className="w-48 shrink-0 self-stretch relative rounded overflow-hidden bg-black/40">
                      <video
                        key={`${current.video}.${videoExt}`}
                        src={`${current.video}.${videoExt}`}
                        autoPlay
                        loop
                        muted
                        playsInline
                        onError={
                          () =>
                            videoExt === 'webm'
                              ? setVideoExt('mp4') // tenta o outro formato
                              : setVideoFailed(true) // nenhum funcionou: esconde
                        }
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    </div>
                  )}

                  {/* Direita: título + recarga/custo + descrição. */}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm">
                      <span className="text-amber-400">{current.key}</span> ·{' '}
                      {current.name}
                    </p>
                    {/* Só mostra a linha se tiver recarga OU custo diferente de 0
                        (a passiva geralmente não tem nenhum dos dois) */}
                    {(current.cooldown ||
                      (current.cost && current.cost !== '0')) && (
                      <p className="text-xs text-white/50 mt-0.5">
                        {current.cooldown && `Recarga: ${current.cooldown}s`}
                        {current.cooldown &&
                          current.cost &&
                          current.cost !== '0' &&
                          ' · '}
                        {current.cost &&
                          current.cost !== '0' &&
                          `Custo: ${current.cost}`}
                      </p>
                    )}
                    <p className="text-sm text-white/70 leading-relaxed mt-2">
                      {current.description}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
