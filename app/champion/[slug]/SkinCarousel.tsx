'use client'

// ----------------------------------------------------------------
// Carrossel de skins na página de detalhe do campeão: uma splash
// grande por vez, setas pra navegar, e as bolinhas de chroma da
// skin atual embaixo. `skins` já vem processado do getChampion()
// (app/champion/[slug]/page.tsx) — aqui é só exibição/navegação.
// ----------------------------------------------------------------

import { useState } from 'react'

type Chroma = { id: number; name: string; colors: string[] }
type Skin = { num: number; name: string; splash: string; chromas: Chroma[] }

// 1 cor = bolinha lisa; 2 cores = metade/metade na diagonal.
function chromaStyle(colors: string[]) {
  if (colors.length >= 2) {
    return {
      background: `linear-gradient(135deg, ${colors[0]} 0 50%, ${colors[1]} 50% 100%)`,
    }
  }
  return { background: colors[0] ?? '#888888' }
}

export default function SkinCarousel({ skins }: { skins: Skin[] }) {
  const [i, setI] = useState(0) // índice da skin exibida
  if (skins.length === 0) return null

  const skin = skins[i]
  // Navegação circular: dir=-1 (anterior) ou +1 (próxima), sempre dentro dos
  // limites do array (o "+ skins.length" evita índice negativo no módulo).
  const go = (dir: number) =>
    setI((prev) => (prev + dir + skins.length) % skins.length)

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-lg border border-white/10">
        <img
          src={skin.splash}
          alt={skin.name}
          className="aspect-[16/9] w-full object-cover object-center"
        />

        {skins.length > 1 && (
          <>
            <button
              onClick={() => go(-1)}
              aria-label="Skin anterior"
              className="absolute left-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/70 cursor-pointer"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              onClick={() => go(1)}
              aria-label="Próxima skin"
              className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/70 cursor-pointer"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </>
        )}

        {/* Nome da skin + contador sobre a base da imagem */}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
          <span className="text-sm font-medium">{skin.name}</span>
          <span className="text-xs tabular-nums text-white/60">
            {i + 1} / {skins.length}
          </span>
        </div>
      </div>

      {/* Chromas da skin atual: uma bolinha por chroma, com a cor dele */}
      {skin.chromas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-white/50">
            Chromas ({skin.chromas.length}):
          </span>
          {skin.chromas.map((c) => (
            <span
              key={c.id}
              title={c.name}
              style={chromaStyle(c.colors)}
              className="h-6 w-6 rounded-full border border-white/30 shadow-sm"
            />
          ))}
        </div>
      )}
    </div>
  )
}
