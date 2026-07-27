'use client'

// ----------------------------------------------------------------
// Lista de habilidades (P/Q/W/E/R) na página de detalhe do campeão.
// Clicar num ícone abre um balão com o vídeo de preview daquela
// habilidade — mesma lógica de fallback .webm -> .mp4 e mesmo CDN
// (Community Dragon) usados no ChampionModal, só que ancorado do
// lado em vez de flutuando perto do cursor.
// ----------------------------------------------------------------

import { useEffect, useRef, useState } from 'react'

type Ability = {
  key: string // P, Q, W, E, R
  name: string
  description: string
  icon: string
  video: string // URL base do preview, SEM extensão (.webm/.mp4 na hora)
}

export default function AbilitiesList({ abilities }: { abilities: Ability[] }) {
  const [open, setOpen] = useState<string | null>(null) // tecla da habilidade aberta
  const [ext, setExt] = useState<'webm' | 'mp4'>('webm') // formato de vídeo tentado agora
  const [failed, setFailed] = useState(false) // nenhum dos dois formatos carregou
  const rootRef = useRef<HTMLDivElement>(null) // pra detectar clique fora e fechar

  const openAbility = (k: string) => {
    if (open === k) {
      setOpen(null) // clicar de novo fecha
      return
    }
    setExt('webm') // nova habilidade: recomeça no .webm
    setFailed(false)
    setOpen(k)
  }

  // Fecha o balão ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="flex flex-col gap-4">
      {abilities.map((ab) => (
        <div key={ab.key} className="relative flex gap-3">
          <button
            type="button"
            onClick={() => openAbility(ab.key)}
            aria-label={`Ver vídeo de ${ab.name}`}
            className="relative shrink-0 self-start cursor-pointer"
          >
            <img
              src={ab.icon}
              alt={ab.name}
              className={`h-12 w-12 rounded border transition-colors ${
                open === ab.key
                  ? 'border-amber-400'
                  : 'border-white/20 hover:border-white/50'
              }`}
            />
            {/* selo da tecla (P/Q/W/E/R), canto inferior */}
            <span className="absolute -bottom-1 -right-1 rounded border border-white/20 bg-neutral-900 px-1 py-0.5 text-[10px] font-bold leading-none">
              {ab.key}
            </span>
            {/* selo de play, canto superior */}
            <span className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-amber-400 text-neutral-900 shadow">
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </button>

          <div className="min-w-0">
            <p className="text-sm font-medium">{ab.name}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-white/60">
              {ab.description}
            </p>
          </div>

          {/* Balão com o vídeo, ancorado abaixo do ícone */}
          {open === ab.key && (
            <div className="absolute left-0 top-14 z-20 w-72 max-w-[90vw] rounded-lg border border-white/15 bg-neutral-950/95 p-2 shadow-xl shadow-black/60 backdrop-blur-sm">
              <div className="absolute -top-1.5 left-5 h-3 w-3 rotate-45 border-l border-t border-white/15 bg-neutral-950/95" />
              {!failed ? (
                <video
                  key={`${ab.video}.${ext}`}
                  src={`${ab.video}.${ext}`}
                  autoPlay
                  loop
                  muted
                  playsInline
                  onError={() =>
                    ext === 'webm' ? setExt('mp4') : setFailed(true)
                  }
                  className="w-full rounded bg-black/40"
                />
              ) : (
                <p className="px-1 py-2 text-xs text-white/50">
                  Vídeo indisponível para esta habilidade.
                </p>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
