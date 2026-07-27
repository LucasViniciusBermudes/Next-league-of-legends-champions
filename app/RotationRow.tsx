'use client'

// ----------------------------------------------------------------
// Tira de campeões da rotação gratuita da semana (topo da home).
// Layout: flex-1 + flex-nowrap em cada item — os ícones dividem a
// largura total igualmente e NUNCA quebram linha, encolhendo juntos
// conforme a quantidade de campeões (ver classe no <div> abaixo).
// Clicar num campeão abre o mesmo ChampionModal usado na grade geral.
// ----------------------------------------------------------------

import { useState } from 'react'
import ChampionModal from './ChampionModal'

type RotationChamp = {
  riotId: string
  slug: string
  name: string
}

export default function RotationRow({
  items,
  version,
  fetchedAt,
}: {
  items: RotationChamp[]
  version: string
  fetchedAt?: string | null
}) {
  const [selected, setSelected] = useState<RotationChamp | null>(null)

  // A rotação é semanal, mas sem data de início/fim vinda da Riot — o único
  // jeito de saber "de qual semana é essa lista" é a data em que o /api/sync
  // rodou por último. Se passou de ~8 dias, provavelmente já trocou.
  const daysSinceSync = fetchedAt
    ? Math.floor((Date.now() - new Date(fetchedAt).getTime()) / 86_400_000)
    : null
  const stale = daysSinceSync !== null && daysSinceSync > 8

  return (
    <>
      {fetchedAt && (
        <p className="text-xs text-white/40 mb-2">
          Atualizado em{' '}
          {new Date(fetchedAt).toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
          {stale && (
            <span className="text-amber-400">
              {' '}
              — pode estar desatualizada, rode o /api/sync
            </span>
          )}
        </p>
      )}

      {/* flex-1 + min-w-0 em cada item: todos dividem a largura igualmente
          e nunca quebram pra uma 2ª linha, só encolhem juntos */}
      <div className="flex flex-nowrap gap-2">
        {items.map((champ) => (
          <button
            key={champ.riotId}
            onClick={() => setSelected(champ)}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <img
              src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${champ.riotId}.png`}
              alt={champ.name}
              className="w-full rounded"
            />
            <p className="text-center text-sm truncate">{champ.name}</p>
          </button>
        ))}
      </div>

      {/* Mesmo modal de detalhes usado na grade geral de campeões */}
      {selected && (
        <ChampionModal
          name={selected.name}
          slug={selected.slug}
          riotId={selected.riotId}
          version={version}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )
}
