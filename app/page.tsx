// ----------------------------------------------------------------
// Home do site: lista TODOS os campeões (com busca/filtro) e, se
// houver, a rotação gratuita da semana no topo.
//
// Filosofia importante: esta página NUNCA fala direto com a Riot.
// Tudo (campeões, classes, dicas, rotas, rotação, versão da Data
// Dragon) já foi gravado no Supabase de antemão — pelos scripts
// scripts/seed.ts e scripts/seed-tips.ts (rodados manualmente) e
// pela rota app/api/sync (rodada por cron). Isso é o que permite a
// home carregar rápido e nunca quebrar por causa de uma Riot key
// expirada: se o sync falhar, ela só mostra os dados da última vez
// que deu certo.
// ----------------------------------------------------------------

import { createClient } from '@supabase/supabase-js'
import ChampionGrid from './ChampionGrid'
import RotationRow from './RotationRow'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export default async function Home() {
  // As 3 consultas não dependem uma da outra, então rodam em paralelo.
  const [{ data: championsRaw }, { data: versionRow }, { data: rotationRow }] =
    await Promise.all([
      supabase
        .from('champions')
        .select(
          'name, slug, riot_id, difficulty, champion_classes(class), tips(tip), champion_roles(role, position)'
        )
        .order('name'),
      supabase
        .from('app_state')
        .select('value')
        .eq('key', 'ddragon_version')
        .maybeSingle(),
      supabase
        .from('rotations')
        .select('free, fetched_at')
        .eq('id', 1)
        .maybeSingle(),
    ])

  // Fallback: se o sync nunca rodou, busca a versão direto da Data Dragon
  // (é só um JSON pequeno, sem API key).
  let version = versionRow?.value
  if (!version) {
    const versionsRes = await fetch(
      'https://ddragon.leagueoflegends.com/api/versions.json',
      { next: { revalidate: 3600 } }
    )
    const versions = await versionsRes.json()
    version = versions[0]
  }

  // Achata os relacionamentos (champion_classes/tips/champion_roles vêm
  // como arrays por causa do join) num formato mais simples pros
  // componentes de tela consumirem.
  const champions = (championsRaw ?? []).map((c) => ({
    name: c.name,
    slug: c.slug,
    riot_id: c.riot_id,
    difficulty: c.difficulty,
    classes: (c.champion_classes ?? []).map(
      (cc: { class: string }) => cc.class
    ),
    tip: (c.tips as { tip: string }[] | null)?.[0]?.tip ?? null,
    roles: ((c.champion_roles ?? []) as { role: string; position: number }[])
      .sort((a, b) => a.position - b.position)
      .map((r) => r.role),
  }))

  // A rotação (tabela `rotations`) só guarda o riot_id de cada campeão
  // free — esse mapa resolve riot_id -> {name, slug} pra exibir e linkar.
  const championByRiotId = new Map(
    champions.map((c) => [c.riot_id, { name: c.name, slug: c.slug }])
  )

  const rotationFree: string[] = (rotationRow?.free as string[]) ?? []

  return (
    <main className="flex flex-col gap-8 p-4">
      {/* Só renderiza a seção se o sync já rodou alguma vez com sucesso */}
      {rotationFree.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold mb-2">
            Rotação gratuita da semana
          </h2>
          <RotationRow
            items={rotationFree.map((riotId) => {
              const champ = championByRiotId.get(riotId)
              return {
                riotId,
                name: champ?.name ?? riotId,
                slug: champ?.slug ?? riotId,
              }
            })}
            version={version}
            fetchedAt={rotationRow?.fetched_at}
          />
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold mb-2">Todos os campeões</h2>
        <ChampionGrid champions={champions} version={version} />
      </section>
    </main>
  )
}
