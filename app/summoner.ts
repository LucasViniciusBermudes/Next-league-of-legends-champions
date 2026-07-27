// ----------------------------------------------------------------
// Tipos + helpers compartilhados entre o Header e o SummonerModal.
// (Não é componente, então não precisa de 'use client'. As funções
//  que usam localStorage só são chamadas no navegador.)
// ----------------------------------------------------------------

// Maior maestria de campeão do invocador (topo do endpoint mastery/v4).
export type Mastery = {
  championName: string
  riotId: string | null // id usado nas URLs de imagem; null se não achou no mapa da DDragon
  level: number
  points: number
}

// Uma partida recente, já resumida (ver app/api/summoner/route.ts).
export type Match = {
  matchId: string
  championName: string
  riotId: string | null
  win: boolean | null // null em modos que não têm vitória/derrota clara
  kills: number
  deaths: number
  assists: number
  gameMode: string
  gameDuration: number // em segundos
}

// Formato completo devolvido por GET /api/summoner e guardado no cache.
export type SummonerData = {
  riotId: string // Riot ID "canônico" (com a capitalização/tag exatos da Riot)
  version: string // versão da Data Dragon usada pra montar as URLs de imagem
  profileIconId: number | null
  summonerLevel: number | null
  topMastery: Mastery | null
  matches: Match[]
}

export const ID_KEY = 'lolchampions:riotId' // localStorage: invocador fixo/último buscado
export const PIN_KEY = 'lolchampions:pinned' // localStorage: '1' se o invocador está fixado
const CACHE_PREFIX = 'lolchampions:cache:' // prefixo das chaves de cache por Riot ID

// --- Cache local ---

// Chave de cache normalizada (minúsculo, sem espaço nas pontas) — assim
// "Faker#KR1" e "faker#kr1 " caem na mesma entrada.
export function cacheKey(riotId: string) {
  return CACHE_PREFIX + riotId.trim().toLowerCase()
}

// Lê o resultado salvo de uma busca anterior (ou null se nunca buscou,
// ou se o JSON salvo estiver corrompido por algum motivo).
export function readCache(riotId: string): SummonerData | null {
  const raw = localStorage.getItem(cacheKey(riotId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as SummonerData
  } catch {
    return null
  }
}

// Busca no servidor e salva no cache em caso de sucesso.
export async function fetchSummoner(
  id: string
): Promise<{ data?: SummonerData; error?: string }> {
  try {
    const res = await fetch(`/api/summoner?riotId=${encodeURIComponent(id)}`)
    const json = await res.json()
    if (!res.ok) return { error: json.error ?? 'Erro ao buscar.' }
    localStorage.setItem(cacheKey(id), JSON.stringify(json)) // só cacheia em caso de sucesso
    return { data: json }
  } catch {
    // fetch rejeitou (sem rede, etc) — não é um erro que a API devolveu
    return { error: 'Erro de conexão.' }
  }
}

// --- URLs da Data Dragon ---

// Ícone quadrado do campeão (usado na maestria e na lista de partidas).
export function squareUrl(version: string, riotId: string | null) {
  return riotId
    ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${riotId}.png`
    : null
}

// Ícone de perfil do invocador (o número vem da própria Riot).
export function profileIconUrl(version: string, iconId: number | null) {
  return iconId !== null
    ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${iconId}.png`
    : null
}

// Splash art (não usa versão). Usado como fundo esmaecido do modal.
export function splashUrl(riotId: string | null) {
  return riotId
    ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${riotId}_0.jpg`
    : null
}

// Segundos -> "m:ss" (ex: 1834 -> "30:34"), pra duração de partida.
export function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
