import { NextRequest } from 'next/server'

// ----------------------------------------------------------------
// GET /api/summoner?riotId=Nome%23TAG
//
// Busca o perfil de um invocador AO VIVO na Riot (por isso precisa
// de RIOT_API_KEY válida a cada chamada — diferente da rota
// /api/sync, que só chama a Riot periodicamente e cacheia no
// Supabase). Devolve: ícone + nível, maior maestria e últimas 3
// partidas, tudo já traduzido de championId numérico pra nome/riot_id
// usável nas imagens da Data Dragon.
//
// Roteamento da Riot: plataforma (ex: br1) -> região de roteamento.
// account-v1 e match-v5 usam a região; mastery-v4 e summoner-v4 usam
// a plataforma. Por isso o mapa abaixo e as duas variáveis
// (platform/regional) mais adiante.
// ----------------------------------------------------------------

const PLATFORM_TO_REGIONAL: Record<string, string> = {
  na1: 'americas',
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  kr: 'asia',
  jp1: 'asia',
  euw1: 'europe',
  eun1: 'europe',
  tr1: 'europe',
  ru: 'europe',
  oc1: 'sea',
  ph2: 'sea',
  sg2: 'sea',
  th2: 'sea',
  tw2: 'sea',
  vn2: 'sea',
}

// ----------------------------------------------------------------
// Mapa championId numérico (ex: "103") -> { id: "Ahri", name: "Ahri" }
// A Riot devolve IDs numéricos; a Data Dragon dá o nome e o riot_id
// usados nas imagens. Cacheado por versão pra não refazer toda hora.
// ----------------------------------------------------------------

type ChampMap = Record<string, { id: string; name: string }>

// Cache em memória do processo (sobrevive entre requisições no mesmo
// servidor, mas não entre deploys/cold starts) — evita rebuscar a
// lista de ~170 campeões em toda busca de invocador.
let champMapCache: { version: string; map: ChampMap } | null = null

async function getChampMap(): Promise<{ version: string; map: ChampMap }> {
  const versionsRes = await fetch(
    'https://ddragon.leagueoflegends.com/api/versions.json',
    { next: { revalidate: 86400 } }
  )
  const versions: string[] = await versionsRes.json()
  const version = versions[0]

  // Versão não mudou desde a última vez: reaproveita o mapa já montado.
  if (champMapCache?.version === version) return champMapCache

  const listRes = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion.json`,
    { next: { revalidate: 86400 } }
  )
  const list = await listRes.json()

  // Os campeões vêm indexados pelo nome (ex: "Ahri"); giramos o mapa pra
  // indexar pelo championId numérico (c.key), que é o que a Riot devolve
  // nos endpoints de maestria/partida.
  const map: ChampMap = {}
  for (const riotId in list.data) {
    const c = list.data[riotId]
    map[c.key] = { id: c.id, name: c.name }
  }

  champMapCache = { version, map }
  return champMapCache
}

// ----------------------------------------------------------------
// GET /api/summoner?riotId=Nome%23TAG
// ----------------------------------------------------------------

export async function GET(request: NextRequest) {
  const riotId = request.nextUrl.searchParams.get('riotId')?.trim()
  const apiKey = process.env.RIOT_API_KEY
  const platform = process.env.RIOT_PLATFORM ?? 'br1'
  const regional = PLATFORM_TO_REGIONAL[platform] ?? 'americas'

  if (!apiKey) {
    return Response.json(
      { error: 'RIOT_API_KEY não configurada no servidor.' },
      { status: 500 }
    )
  }

  // Riot ID sempre tem o formato Nome#TAG — sem o "#" nem vale tentar.
  if (!riotId || !riotId.includes('#')) {
    return Response.json(
      { error: 'Informe o Riot ID no formato Nome#TAG.' },
      { status: 400 }
    )
  }

  // Separa "Nome#TAG" pegando o ÚLTIMO "#" (o nome em si pode conter "#"
  // em teoria, então não dá pra usar o primeiro).
  const hashIndex = riotId.lastIndexOf('#')
  const gameName = riotId.slice(0, hashIndex)
  const tagLine = riotId.slice(hashIndex + 1)

  // Helper: todo fetch pra Riot precisa do header de autenticação e não
  // deve ser cacheado pelo Next (dados de invocador mudam a todo momento).
  const riot = (url: string) =>
    fetch(url, { headers: { 'X-Riot-Token': apiKey }, cache: 'no-store' })

  // 1. Riot ID -> PUUID (identificador único e estável da conta)
  const accRes = await riot(
    `https://${regional}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
      gameName
    )}/${encodeURIComponent(tagLine)}`
  )

  if (accRes.status === 404) {
    return Response.json({ error: 'Riot ID não encontrado.' }, { status: 404 })
  }
  if (accRes.status === 401 || accRes.status === 403) {
    return Response.json(
      { error: 'Chave da Riot inválida ou expirada.' },
      { status: accRes.status }
    )
  }
  if (!accRes.ok) {
    return Response.json(
      { error: `Erro ao buscar conta (${accRes.status}).` },
      { status: accRes.status }
    )
  }

  const account = await accRes.json()
  const puuid: string = account.puuid
  // Devolve com a capitalização/tag EXATOS da Riot, não o que o usuário
  // digitou (útil pra corrigir maiúsculas/minúsculas na busca).
  const canonicalRiotId = `${account.gameName}#${account.tagLine}`

  const { version, map } = await getChampMap()

  // 2. perfil (ícone) + 3. maior maestria + 4. ids das partidas — as 3
  // chamadas são independentes entre si, então rodam em paralelo.
  const [summonerRes, masteryRes, idsRes] = await Promise.all([
    riot(
      `https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${puuid}`
    ),
    riot(
      `https://${platform}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top?count=1`
    ),
    riot(
      `https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?count=3`
    ),
  ])

  // --- Perfil (ícone + nível) ---
  // Falha aqui não é fatal pro resto da resposta — só fica null.
  let profileIconId: number | null = null
  let summonerLevel: number | null = null
  if (summonerRes.ok) {
    const s = await summonerRes.json()
    profileIconId = s.profileIconId ?? null
    summonerLevel = s.summonerLevel ?? null
  }

  // --- Maior maestria ---
  let topMastery: {
    championName: string
    riotId: string | null
    level: number
    points: number
  } | null = null

  if (masteryRes.ok) {
    const arr = await masteryRes.json()
    if (Array.isArray(arr) && arr.length > 0) {
      const m = arr[0] // top=1 na query, então só vem 1 item mesmo
      const champ = map[String(m.championId)]
      topMastery = {
        // Sem o campeão no mapa (patch muito novo?), cai pro ID cru mesmo
        championName: champ?.name ?? String(m.championId),
        riotId: champ?.id ?? null,
        level: m.championLevel,
        points: m.championPoints,
      }
    }
  }

  // --- Últimas 3 partidas ---
  let matches: Array<{
    matchId: string
    championName: string
    riotId: string | null
    win: boolean | null
    kills: number
    deaths: number
    assists: number
    gameMode: string
    gameDuration: number
  }> = []

  if (idsRes.ok) {
    const ids: string[] = await idsRes.json()
    // Busca o detalhe de cada partida em paralelo; se uma falhar, vira
    // null e é descartada abaixo (não trava as outras).
    const details = await Promise.all(
      ids.map((id) =>
        riot(
          `https://${regional}.api.riotgames.com/lol/match/v5/matches/${id}`
        ).then((r) => (r.ok ? r.json() : null))
      )
    )

    matches = details
      .filter((d): d is NonNullable<typeof d> => d !== null)
      .map((d) => {
        // O detalhe da partida lista todos os 10 jogadores; acha o nosso
        // pelo PUUID pra pegar só os dados dele.
        const p = d.info.participants.find(
          (x: { puuid: string }) => x.puuid === puuid
        )
        const champ = p ? map[String(p.championId)] : undefined
        return {
          matchId: d.metadata.matchId,
          // Fallback em cadeia: nome pelo mapa -> nome cru que a Riot já
          // manda no participante -> "?" se nada disso existir.
          championName: champ?.name ?? p?.championName ?? '?',
          riotId: champ?.id ?? p?.championName ?? null,
          win: p?.win ?? null, // null em modos sem vitória/derrota (ex: alguns eventos)
          kills: p?.kills ?? 0,
          deaths: p?.deaths ?? 0,
          assists: p?.assists ?? 0,
          gameMode: d.info.gameMode,
          gameDuration: d.info.gameDuration,
        }
      })
  }

  return Response.json({
    riotId: canonicalRiotId,
    version,
    profileIconId,
    summonerLevel,
    topMastery,
    matches,
  })
}
