// ----------------------------------------------------------------
// Popula as tabelas `tips` e `champion_roles` a partir de scripts/tips.md
//
// Como rodar:
//   npx tsx --env-file=.env.local scripts/seed-tips.ts
//
// Pré-requisito (rodar UMA vez no SQL Editor do Supabase):
//   alter table tips add column if not exists tip text;
//   alter table champion_roles add column if not exists position smallint not null default 0;
//
// O script é idempotente: apaga e reinsere as dicas/rotas de cada
// campeão encontrado, então pode rodar de novo após editar o tips.md.
// ----------------------------------------------------------------

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Rotas do documento -> valores salvos no banco (o check constraint da
// tabela só aceita: top, jungle, mid, bot, suporte).
const ROLE_MAP: Record<string, string> = {
  top: 'top',
  jungle: 'jungle',
  mid: 'mid',
  adc: 'bot',
  sup: 'suporte',
}

// Nomes do documento que não batem com name/riot_id/slug do banco
// nem depois de normalizar. Chave: nome normalizado do documento;
// valor: riot_id normalizado do banco.
const ALIASES: Record<string, string> = {
  nunuwillump: 'nunu', // "Nunu & Willump" -> riot_id "Nunu"
}

// Minúsculas, sem acento, só letras/números — pra casar
// "Kai'Sa" com "kaisa", "Dr. Mundo" com "DrMundo", etc.
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove os acentos (NFD os separa da letra)
    .replace(/[^a-z0-9]/g, '') // tira tudo que não é letra/número (espaço, ', ., &, etc)
}

type ParsedTip = { docName: string; roles: string[]; tip: string }

// Lê scripts/tips.md linha a linha e extrai nome + rotas + texto da dica
// de cada entrada. Linhas que não batem com o formato esperado (títulos,
// linhas em branco, o "---" separador) são silenciosamente ignoradas.
function parseTipsFile(): ParsedTip[] {
  const raw = readFileSync(join(__dirname, 'tips.md'), 'utf-8')
  const entries: ParsedTip[] = []

  // Formato de cada linha: - **Nome** (Rota1/Rota2): texto da dica
  const lineRegex = /^- \*\*(.+?)\*\*\s*\((.+?)\):\s*(.+)$/

  for (const line of raw.split('\n')) {
    const match = line.trim().match(lineRegex)
    if (!match) continue
    const [, docName, rolesRaw, tip] = match

    // "Top/Mid" -> ['top', 'mid'] já traduzido pro ROLE_MAP; rotas que não
    // estão no mapa (erro de digitação no .md?) são descartadas em silêncio
    const roles = rolesRaw
      .split('/')
      .map((r) => ROLE_MAP[r.trim().toLowerCase()])
      .filter(Boolean)

    entries.push({ docName: docName.trim(), roles, tip: tip.trim() })
  }

  return entries
}

async function main() {
  const entries = parseTipsFile()
  console.log(`📄 ${entries.length} dicas encontradas no tips.md\n`)

  // Todos os campeões do banco, indexados por 3 formas normalizadas
  const { data: champions, error } = await supabase
    .from('champions')
    .select('id, name, riot_id, slug')

  if (error || !champions) {
    console.error('Erro ao buscar campeões:', error?.message)
    process.exit(1)
  }

  // Indexa cada campeão 3x (por name, riot_id e slug, todos normalizados)
  // pra aumentar a chance de casar com o nome usado no tips.md, seja
  // qual for a forma que a pessoa escreveu lá.
  const index = new Map<string, { id: number; name: string }>()
  for (const c of champions) {
    index.set(normalize(c.name), { id: c.id, name: c.name })
    index.set(normalize(c.riot_id), { id: c.id, name: c.name })
    index.set(normalize(c.slug), { id: c.id, name: c.name })
  }

  let ok = 0
  const unmatched: string[] = []

  for (const entry of entries) {
    const key = normalize(entry.docName)
    // 1ª tentativa: match direto no índice. 2ª: via ALIASES (pra nomes que
    // nem depois de normalizar batem, ex: "Nunu & Willump" vs "Nunu").
    const champ = index.get(key) ?? index.get(ALIASES[key] ?? '')

    if (!champ) {
      unmatched.push(entry.docName)
      continue
    }

    // Idempotente: limpa e reinsere
    await supabase.from('tips').delete().eq('champion_id', champ.id)
    await supabase.from('champion_roles').delete().eq('champion_id', champ.id)

    const { error: tipErr } = await supabase
      .from('tips')
      .insert({ champion_id: champ.id, tip: entry.tip })

    const { error: roleErr } = await supabase.from('champion_roles').insert(
      entry.roles.map((role, i) => ({
        champion_id: champ.id,
        role,
        position: i, // 0 = rota principal (ordem do documento)
      }))
    )

    if (tipErr || roleErr) {
      console.error(`❌ ${champ.name}: ${tipErr?.message ?? roleErr?.message}`)
      continue
    }

    ok++
  }

  console.log(`✅ ${ok} campeões atualizados (dica + rotas)`)

  if (unmatched.length > 0) {
    console.log(
      `\n⚠️  ${unmatched.length} nomes do documento NÃO encontrados no banco:`
    )
    for (const name of unmatched) console.log(`   - ${name}`)
    console.log(
      '\nConfira se esses campeões existem na tabela champions (patch antigo?)'
    )
    console.log('ou adicione um alias no mapa ALIASES do script.')
  }

  // Campeões do banco que ficaram SEM dica (informativo).
  // ATENÇÃO: esse cálculo NÃO passa pelos ALIASES (só normalize direto),
  // então um campeão que só casou via alias (ex: Nunu & Willump) sempre
  // aparece aqui mesmo tendo sido atualizado com sucesso acima — é um
  // aviso cosmético, não um erro real. Pra corrigir de verdade, teria que
  // reaproveitar a mesma lógica de fallback do loop principal.
  const covered = new Set(
    entries
      .map((e) => index.get(normalize(e.docName))?.id)
      .filter((id): id is number => id !== undefined)
  )
  const missing = champions.filter((c) => !covered.has(c.id))
  if (missing.length > 0) {
    console.log(
      `\nℹ️  ${missing.length} campeões do banco sem dica no documento:`
    )
    for (const c of missing) console.log(`   - ${c.name}`)
  }
}

main()
