'use client'

// ----------------------------------------------------------------
// Modal de perfil do invocador (Header abre ele — nem no clique no
// invocador fixo, nem numa busca com o pin ativo). Só exibe os
// dados que já vieram prontos em `data`; não busca nada sozinho.
// ----------------------------------------------------------------

import {
  type SummonerData,
  squareUrl,
  profileIconUrl,
  splashUrl,
  formatDuration,
} from './summoner'

type Props = {
  data: SummonerData | null
  loading: boolean // primeira busca desse ID, ainda sem nada em cache pra mostrar
  revalidating: boolean // já tem `data` na tela, buscando uma versão mais nova por trás
  consulta: boolean // true = isso é uma consulta pontual (não é o invocador fixo)
  onClose: () => void
}

export default function SummonerModal({
  data,
  loading,
  revalidating,
  consulta,
  onClose,
}: Props) {
  // Splash de fundo: prioriza o campeão de maior maestria; se não tiver,
  // usa o campeão da partida mais recente.
  const bg = data
    ? splashUrl(data.topMastery?.riotId ?? data.matches[0]?.riotId ?? null)
    : null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="bg-neutral-900 border border-white/10 rounded-lg w-full max-w-md p-6 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Splash art do campeão principal, esmaecido, ao fundo */}
        {bg && (
          <img
            src={bg}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-20"
          />
        )}

        <button
          onClick={onClose}
          className="absolute top-3 right-3 z-20 text-white/80 hover:text-white"
          aria-label="Fechar"
        >
          ✕
        </button>

        <div className="relative z-10">
          {/* Só aparece na 1ª busca de um ID sem nada em cache — depois
              disso `data` sempre existe e some pra dar lugar ao conteúdo */}
          {loading && !data && (
            <p className="text-sm text-white/60">Carregando...</p>
          )}

          {data && (
            <>
              {/* Cabeçalho: ícone + Riot ID + nível */}
              <div className="flex items-center gap-3 mb-5 pr-6">
                {profileIconUrl(data.version, data.profileIconId) && (
                  <img
                    src={profileIconUrl(data.version, data.profileIconId)!}
                    alt=""
                    className="w-12 h-12 rounded-full border border-white/20"
                  />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold leading-tight">
                      {data.riotId}
                    </h3>
                    {/* Selo "consulta": deixa claro que este NÃO é o
                        invocador fixo no cabeçalho, é só uma busca pontual */}
                    {consulta && (
                      <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 text-white/60">
                        consulta
                      </span>
                    )}
                  </div>
                  {data.summonerLevel !== null && (
                    <p className="text-xs text-white/50">
                      Nível {data.summonerLevel}
                      {revalidating && ' · atualizando...'}
                    </p>
                  )}
                </div>
              </div>

              {/* Maior maestria — vem do endpoint champion-mastery/v4,
                  já resolvido pro nome/riot_id do campeão em api/summoner */}
              <section className="mb-6">
                <h4 className="text-sm font-semibold text-white/60 mb-2">
                  Maior maestria
                </h4>
                {data.topMastery ? (
                  <div className="flex items-center gap-3">
                    {squareUrl(data.version, data.topMastery.riotId) && (
                      <img
                        src={squareUrl(data.version, data.topMastery.riotId)!}
                        alt={data.topMastery.championName}
                        className="w-12 h-12 rounded"
                      />
                    )}
                    <div>
                      <p className="font-medium">
                        {data.topMastery.championName}
                      </p>
                      <p className="text-sm text-white/60">
                        Nível {data.topMastery.level} ·{' '}
                        {data.topMastery.points.toLocaleString('pt-BR')} pts
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-white/60">
                    Nenhuma maestria encontrada.
                  </p>
                )}
              </section>

              {/* Últimas 3 partidas — vitória/derrota fica null em modos
                  sem essa informação (ex: ARAM antigo), por isso o check */}
              <section>
                <h4 className="text-sm font-semibold text-white/60 mb-2">
                  Últimas 3 partidas
                </h4>
                {data.matches.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {data.matches.map((m) => (
                      <li
                        key={m.matchId}
                        className="flex items-center gap-3 rounded-md border border-white/10 bg-neutral-900/40 p-2"
                      >
                        {squareUrl(data.version, m.riotId) && (
                          <img
                            src={squareUrl(data.version, m.riotId)!}
                            alt={m.championName}
                            className="w-9 h-9 rounded"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {m.championName}
                          </p>
                          <p className="text-xs text-white/50">
                            {m.gameMode} · {formatDuration(m.gameDuration)}
                          </p>
                        </div>
                        <div className="text-right">
                          {m.win !== null && (
                            <p
                              className={`text-xs font-semibold ${
                                m.win ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {m.win ? 'Vitória' : 'Derrota'}
                            </p>
                          )}
                          <p className="text-xs text-white/60">
                            {m.kills}/{m.deaths}/{m.assists}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-white/60">
                    Nenhuma partida recente encontrada.
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
