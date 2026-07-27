import { createClient } from '@supabase/supabase-js'

// ----------------------------------------------------------------
// GET /api/sync
//
// Sincroniza com o Supabase as duas coisas que dependem da Riot API:
//   - a rotação gratuita da semana (tabela `rotations`, id=1)
//   - a versão atual da Data Dragon (tabela `app_state`, key='ddragon_version')
//
// Depois de rodar isso uma vez, a home (app/page.tsx) lê tudo do banco
// — não precisa mais de RIOT_API_KEY válida pra navegar no site, só
// pra rodar este sync (ex.: 1x por dia, manual ou por cron).
//
// Como rodar:
//   - Local: abra http://localhost:3000/api/sync no navegador (ou curl).
//   - Produção: já está agendado via vercel.json (1x por dia). A Vercel
//     dispara sozinha — não precisa de cron externo.
//
// Proteção: a Vercel envia automaticamente o header
// "Authorization: Bearer <CRON_SECRET>" quando ELA MESMA dispara esse
// endpoint via vercel.json (ver arquivo na raiz do projeto). Defina
// CRON_SECRET nas variáveis de ambiente do projeto na Vercel — sem
// isso configurado, a rota fica aberta (ok pra dev local).
// ----------------------------------------------------------------

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(request: Request) {
  // Se CRON_SECRET estiver configurado, exige o header que a Vercel manda
  // sozinha ao disparar o cron (ver bloco de comentário acima).
  const secret = process.env.CRON_SECRET
  if (secret) {
    const auth = request.headers.get('authorization')
    if (auth !== `Bearer ${secret}`) {
      return Response.json({ error: 'Não autorizado.' }, { status: 401 })
    }
  }

  const apiKey = process.env.RIOT_API_KEY
  const platform = process.env.RIOT_PLATFORM ?? 'br1'

  if (!apiKey) {
    return Response.json(
      { error: 'RIOT_API_KEY não configurada no servidor.' },
      { status: 500 }
    )
  }

  try {
    // 1. Versão atual da Data Dragon (pública, sem key).
    const versionsRes = await fetch(
      'https://ddragon.leagueoflegends.com/api/versions.json'
    )
    const versions: string[] = await versionsRes.json()
    const version = versions[0]

    // 2. Mapa championId numérico -> riot_id (ex: "103" -> "Ahri"),
    //    pra traduzir os IDs que a Riot devolve na rotação.
    const champListRes = await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion.json`
    )
    const champList = await champListRes.json()
    const idToRiotId: Record<string, string> = {}
    // Os campeões vêm indexados pelo nome (ex: "Ahri"); giramos o mapa pra
    // indexar pelo championId numérico (c.key), que é o formato que a
    // rotação da Riot usa.
    for (const riotIdKey in champList.data) {
      const c = champList.data[riotIdKey]
      idToRiotId[c.key] = c.id
    }

    // 3. Rotação gratuita da semana (essa chamada PRECISA da Riot key).
    const rotationRes = await fetch(
      `https://${platform}.api.riotgames.com/lol/platform/v3/champion-rotations`,
      { headers: { 'X-Riot-Token': apiKey }, cache: 'no-store' }
    )

    if (rotationRes.status === 401 || rotationRes.status === 403) {
      return Response.json(
        { error: 'Chave da Riot inválida ou expirada.' },
        { status: rotationRes.status }
      )
    }
    if (!rotationRes.ok) {
      return Response.json(
        { error: `Erro ao buscar rotação (${rotationRes.status}).` },
        { status: rotationRes.status }
      )
    }

    const rotation = await rotationRes.json()
    // A Riot renomeou os campos dessa resposta em algum momento: hoje vem
    // como `sr` (rotação normal) em vez do antigo `freeChampionIds`.
    // Mantemos os dois nomes como fallback, pra não quebrar de novo se
    // reverterem ou se algum ambiente ainda devolver o formato antigo.
    const freeIds: number[] = rotation.sr ?? rotation.freeChampionIds ?? []
    const freeRiotIds = freeIds
      .map((id) => idToRiotId[String(id)])
      .filter(Boolean)

    // 4. Compara com o que já está no banco — só grava se for diferente de
    //    verdade. Assim `fetched_at` reflete "quando a rotação mudou", não
    //    "quando o robô rodou" (e dá pra chamar essa rota com frequência,
    //    tipo 1x por dia, sem gerar escrita à toa quando nada mudou).
    const [{ data: currentRotation }, { data: currentVersion }] =
      await Promise.all([
        supabase.from('rotations').select('free').eq('id', 1).maybeSingle(),
        supabase
          .from('app_state')
          .select('value')
          .eq('key', 'ddragon_version')
          .maybeSingle(),
      ])

    // Compara duas listas de riot_id ignorando ordem (por isso o sort
    // antes do join) — a Riot não garante a mesma ordem entre chamadas.
    const sameSet = (a: string[], b: string[] | null | undefined) =>
      !!b &&
      a.length === b.length &&
      [...a].sort().join() === [...b].sort().join()

    const rotationChanged = !sameSet(freeRiotIds, currentRotation?.free)
    const versionChanged = currentVersion?.value !== version

    // Nada pra fazer: nem a rotação nem a versão mudaram desde o último
    // sync — sai sem tocar no banco.
    if (!rotationChanged && !versionChanged) {
      return Response.json({
        ok: true,
        changed: false,
        version,
        freeChampionsCount: freeRiotIds.length,
        message: 'Nada mudou desde a última sincronização.',
      })
    }

    // 5. Grava só o que de fato mudou.
    const writes = [] // acumula só as escritas necessárias, roda tudo junto no fim
    if (rotationChanged) {
      writes.push(
        supabase
          .from('rotations')
          .upsert({
            id: 1,
            free: freeRiotIds,
            fetched_at: new Date().toISOString(),
          })
      )
    }
    if (versionChanged) {
      writes.push(
        supabase
          .from('app_state')
          .upsert({ key: 'ddragon_version', value: version })
      )
    }

    const results = await Promise.all(writes)
    const writeError = results.find((r) => r.error)?.error // 1º erro que achar, se algum

    if (writeError) {
      return Response.json({ error: writeError.message }, { status: 500 })
    }

    return Response.json({
      ok: true,
      changed: true,
      rotationChanged,
      versionChanged,
      version,
      freeChampionsCount: freeRiotIds.length,
      freeChampions: freeRiotIds,
    })
  } catch (err) {
    // Qualquer falha inesperada (rede, JSON malformado, etc) — nunca deixa
    // o cron "quebrar silenciosamente"; sempre devolve algo explicável.
    return Response.json(
      { error: err instanceof Error ? err.message : 'Erro desconhecido.' },
      { status: 500 }
    )
  }
}
