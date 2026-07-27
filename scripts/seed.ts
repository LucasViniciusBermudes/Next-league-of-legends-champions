// ----------------------------------------------------------------
// Popula do zero as tabelas `champions`, `champion_classes` e
// `abilities` a partir da Data Dragon (pública, sem API key).
//
// Como rodar (uma vez, ou de novo a cada patch novo de campeão):
//   npx tsx --env-file=.env.local scripts/seed.ts
//
// Não é idempotente: roda um INSERT simples por campeão, então
// rodar 2x duplica tudo. Se precisar repetir, limpe as 3 tabelas
// antes (nessa ordem, por causa das foreign keys: abilities e
// champion_classes primeiro, depois champions).
// ----------------------------------------------------------------

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

// ----------------------------------------------------------------
// Cliente Supabase com service_role (bypassa o RLS)
// ----------------------------------------------------------------

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// ----------------------------------------------------------------
// Tipos da Data Dragon (só os campos que este script usa)
// ----------------------------------------------------------------

interface DDragonChampion {
  id: string // riot_id (ex: "Ahri"), usado nas URLs de imagem
  name: string
  title: string
  lore?: string
  blurb: string // resumo curto — é o que vira `lore` na tabela champions
  tags: string[] // classes em inglês (Assassin, Mage, etc), ver CLASS_MAP
  info: {
    attack: number
    defense: number
    magic: number
    difficulty: number // 0-10 "cru" da Riot, ver difficultyLevel()
  }
  spells: DDragonSpell[] // sempre 4, na ordem Q/W/E/R
  passive: DDragonPassive
}

interface DDragonSpell {
  id: string
  name: string
  description: string
  cooldownBurn: string // recarga já formatada como texto (ex: "8/7/6/5/4")
  costBurn: string
}

interface DDragonPassive {
  name: string
  description: string
}

// ----------------------------------------------------------------
// Mapeamentos
// ----------------------------------------------------------------

// tag em inglês da Data Dragon -> valor salvo na coluna `class`
const CLASS_MAP: Record<string, string> = {
  Assassin: 'assassino',
  Fighter: 'guerreiro',
  Mage: 'mago',
  Marksman: 'atirador',
  Support: 'suporte',
  Tank: 'tanque',
}

const ABILITY_KEYS = ['Q', 'W', 'E', 'R'] as const // ordem fixa dos spells

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

// "Kai'Sa" -> "kaisa", "Dr. Mundo" -> "dr-mundo" — usado como slug na URL.
function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^a-z0-9]+/g, '-') // qualquer resto (apóstrofo, espaço, ponto) -> hífen
    .replace(/(^-|-$)/g, '') // tira hífen sobrando na ponta
}

// Reduz a escala 0-10 da Riot pra 1-3 (Fácil/Médio/Difícil), usada em
// toda a UI (ChampionGrid, ChampionModal, etc).
function difficultyLevel(value: number): number {
  if (value <= 3) return 1
  if (value <= 6) return 2
  return 3
}

// ----------------------------------------------------------------
// Busca lista de campeões na Data Dragon
// ----------------------------------------------------------------

// Pega a versão mais recente e a lista de TODOS os riot_ids (ex: "Ahri",
// "Aatrox", ...) disponíveis nessa versão.
async function fetchChampionList(): Promise<string[]> {
  console.log('📡 Buscando versão mais recente da Data Dragon...')
  const versionsRes = await fetch('https://ddragon.leagueoflegends.com/api/versions.json')
  const versions: string[] = await versionsRes.json()
  const latest = versions[0]
  console.log(`✅ Versão: ${latest}`)

  console.log('📡 Buscando lista de campeões...')
  const listRes = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${latest}/data/pt_BR/champion.json`
  )
  const listData = await listRes.json()
  const ids: string[] = Object.keys(listData.data) // as chaves do objeto SÃO os riot_ids
  console.log(`✅ ${ids.length} campeões encontrados`)
  // Devolve junto com a versão pra não precisar buscar de novo em main().
  return ids.map(id => ({ id, version: latest })) as any
}

// ----------------------------------------------------------------
// Busca detalhes de um campeão
// ----------------------------------------------------------------

// Detalhe completo (habilidades, lore, tags) de UM campeão específico.
async function fetchChampionDetail(id: string, version: string): Promise<DDragonChampion> {
  const res = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion/${id}.json`
  )
  const data = await res.json()
  return data.data[id]
}

// ----------------------------------------------------------------
// Insere um campeão completo no Supabase
// ----------------------------------------------------------------

// Insere UM campeão e tudo que depende dele (classes + habilidades).
// Se o insert principal falhar, aborta esse campeão (sem championId não
// tem como inserir o resto) mas não trava o loop do main().
async function insertChampion(champ: DDragonChampion, version: string) {
  const slug = toSlug(champ.name)

  // 1. Insere o campeão
  const { data: inserted, error: champError } = await supabase
    .from('champions')
    .insert({
      slug,
      name: champ.name,
      title: champ.title,
      lore: champ.blurb,
      difficulty: difficultyLevel(champ.info.difficulty),
      riot_id: champ.id,
    })
    .select('id')
    .single()

  if (champError) {
    console.error(`❌ Erro ao inserir ${champ.name}:`, champError.message)
    return
  }

  const championId = inserted.id

  // 2. Insere as classes (Assassino, Mago, etc) — pode ser mais de uma
  const classes = champ.tags
    .map(tag => CLASS_MAP[tag])
    .filter(Boolean) // tags sem mapeamento (raro) são ignoradas

  if (classes.length > 0) {
    await supabase.from('champion_classes').insert(
      classes.map(cls => ({ champion_id: championId, class: cls }))
    )
  }

  // 3. Insere a passiva (sempre 1, sem recarga/custo — por isso não tem
  //    esses campos aqui, diferente do insert dos spells abaixo)
  await supabase.from('abilities').insert({
    champion_id: championId,
    key: 'P',
    name: champ.passive.name,
    description: champ.passive.description,
    riot_icon_id: champ.id,
  })

  // 4. Insere Q, W, E, R (sempre nessa ordem no array da Data Dragon)
  const spellInserts = champ.spells.map((spell, i) => ({
    champion_id: championId,
    key: ABILITY_KEYS[i],
    name: spell.name,
    description: spell.description,
    cooldown: spell.cooldownBurn,
    cost: spell.costBurn,
    riot_icon_id: spell.id,
  }))

  await supabase.from('abilities').insert(spellInserts)

  console.log(`✅ ${champ.name} inserido`)
}

// ----------------------------------------------------------------
// Main
// ----------------------------------------------------------------

// Roda tudo: busca a lista, insere campeão por campeão, e mostra um
// resumo no fim (quantos deram certo e quantos falharam).
async function main() {
  console.log('\n🎮 Iniciando seed dos campeões de LoL...\n')

  const champList = await fetchChampionList() as any[]
  const version = champList[0].version // todos os itens têm a mesma versão
  const ids = champList.map((c: any) => c.id)

  let success = 0
  let failed = 0

  for (const id of ids) {
    try {
      const champ = await fetchChampionDetail(id, version)
      await insertChampion(champ, version)
      success++
    } catch (err) {
      console.error(`❌ Falha em ${id}:`, err)
      failed++
    }

    // Pequena pausa pra não sobrecarregar a API da Riot
    await new Promise(r => setTimeout(r, 100))
  }

  console.log(`\n🏁 Seed finalizado! ${success} inseridos, ${failed} falhas.`)
}

main()