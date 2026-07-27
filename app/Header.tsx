'use client'

// ----------------------------------------------------------------
// Cabeçalho do site: logo + busca de invocador (Riot ID) + o
// "invocador fixo" que fica exibido permanentemente.
//
// Mecânica do "pin" (fixar):
//   - Sem fixar: toda busca SUBSTITUI o invocador mostrado no
//     cabeçalho (e ele fica salvo no localStorage pra persistir
//     entre visitas).
//   - Fixado: o invocador do cabeçalho não muda mais; toda busca
//     nova abre num modal separado como "consulta" (só pra ver),
//     sem tocar no que está fixo. Pra trocar o fixo, precisa
//     destixar primeiro.
//
// Cache: cada busca tenta mostrar o resultado salvo (localStorage,
// via readCache) instantaneamente, e revalida por trás com
// fetchSummoner — por isso os estados de loading/revalidating.
// ----------------------------------------------------------------

import { useEffect, useState } from 'react'
import SummonerModal from './SummonerModal'
import {
  type SummonerData,
  ID_KEY,
  PIN_KEY,
  readCache,
  fetchSummoner,
  profileIconUrl,
} from './summoner'

// Ícone de alfinete (pin) usado no botão de fixar o invocador.
function PinIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  )
}

export default function Header() {
  const [query, setQuery] = useState('') // barra de busca
  const [data, setData] = useState<SummonerData | null>(null) // invocador da tela inicial
  const [pinned, setPinned] = useState(false) // true = invocador acima está fixado
  const [open, setOpen] = useState(false) // modal de perfil aberto?
  const [dialogData, setDialogData] = useState<SummonerData | null>(null) // o que o dialog mostra
  const [loading, setLoading] = useState(false) // 1ª busca desse ID (sem cache pra mostrar)
  const [revalidating, setRevalidating] = useState(false) // já tem algo na tela, buscando versão nova
  const [searchError, setSearchError] = useState<string | null>(null)

  // Restaura o invocador fixo e o estado do pin (só no navegador).
  useEffect(() => {
    setPinned(localStorage.getItem(PIN_KEY) === '1')
    const savedId = localStorage.getItem(ID_KEY)
    if (savedId) {
      const cached = readCache(savedId)
      if (cached) setData(cached)
    }
  }, [])

  // Fixa/solta o invocador atual. Só afeta o comportamento da PRÓXIMA busca
  // (ver função search abaixo) — não muda quem está sendo exibido agora.
  function togglePin() {
    const next = !pinned
    setPinned(next)
    localStorage.setItem(PIN_KEY, next ? '1' : '')
  }

  // Chamada ao apertar Enter na busca. O comportamento muda bastante conforme
  // `pinned`: veja o comentário grande no topo do arquivo.
  async function search(rawId: string) {
    const id = rawId.trim()
    if (!id.includes('#')) {
      setSearchError('Use o formato Nome#TAG.')
      return
    }
    setSearchError(null)
    const cached = readCache(id)

    // Com o ID fixado: modo consulta — mostra no dialog e NÃO troca o fixo.
    if (pinned && data) {
      setDialogData(cached ?? null)
      setOpen(true)
      if (cached) setRevalidating(true)
      else setLoading(true)

      const { data: fresh, error } = await fetchSummoner(id)
      if (fresh) setDialogData(fresh)
      else if (!cached) {
        // Sem cache E sem resposta nova: não tem nada pra mostrar, fecha o
        // dialog e devolve o erro pra tela de busca em vez de deixar aberto.
        setOpen(false)
        setSearchError(error ?? 'Erro ao buscar.')
      }
      setLoading(false)
      setRevalidating(false)
      setQuery('')
      return
    }

    // Sem fixar: a busca vira o invocador da tela inicial (persiste no
    // localStorage pra continuar aparecendo em futuras visitas).
    localStorage.setItem(ID_KEY, id)
    if (cached) setData(cached)
    const { data: fresh, error } = await fetchSummoner(id)
    if (fresh) {
      setData(fresh)
      setQuery('')
    } else if (!cached) {
      setSearchError(error ?? 'Erro ao buscar.')
    }
  }

  // Clicar no invocador fixo: abre o dialog e revalida por trás.
  async function openDialog() {
    if (!data) return
    setDialogData(data)
    setOpen(true)
    setRevalidating(true)
    const { data: fresh } = await fetchSummoner(data.riotId)
    if (fresh) {
      setData(fresh)
      setDialogData(fresh)
    }
    setRevalidating(false)
  }

  const headerIcon = data
    ? profileIconUrl(data.version, data.profileIconId)
    : null
  // "Consulta" = o dialog está mostrando um invocador DIFERENTE do fixo no
  // cabeçalho (resultado de uma busca com pin ativo). Usado só pra ajustar
  // o texto/comportamento do SummonerModal (ex: não mostrar botão de fixar).
  const isConsulta =
    !!dialogData &&
    !!data &&
    dialogData.riotId.toLowerCase() !== data.riotId.toLowerCase()

  return (
    <>
      <header className="flex items-center gap-3 px-4 py-3 border-b border-black/10">
        <img
          src="/league-icon.svg"
          alt="League of Legends"
          className="h-7 w-auto"
        />
        <span className="font-semibold">LoL Champions</span>

        {/* Barra de busca */}
        <div className="ml-auto relative">
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              if (searchError) setSearchError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') search(query)
            }}
            placeholder={pinned ? 'Consultar Nome#TAG' : 'Buscar Nome#TAG'}
            aria-label="Buscar invocador"
            className="w-44 px-3 py-1 rounded-md bg-white/5 border border-white/20 text-sm outline-none focus:border-white/50"
          />
          {searchError && (
            <p className="absolute left-0 top-full mt-1 text-xs text-red-400">
              {searchError}
            </p>
          )}
        </div>

        {/* Invocador fixo do lado (ícone + Riot ID + botão de fixar) */}
        {data && (
          <div className="relative flex items-center gap-2 shrink-0">
            <button
              onClick={openDialog}
              title="Ver perfil"
              className="flex items-center gap-2 cursor-pointer"
            >
              {headerIcon && (
                <img
                  src={headerIcon}
                  alt=""
                  className="w-9 h-9 rounded-full border border-white/20"
                />
              )}
              <span className="text-sm font-medium truncate max-w-40">
                {data.riotId}
              </span>
            </button>

            {/* Pin no canto inferior direito do ícone */}
            <button
              onClick={togglePin}
              aria-pressed={pinned}
              title={
                pinned
                  ? 'ID fixado — buscas só consultam. Clique pra soltar.'
                  : 'Fixar este ID na tela inicial'
              }
              className={`absolute -bottom-1 left-[26px] flex h-4 w-4 items-center justify-center rounded-full border cursor-pointer transition-colors ${
                pinned
                  ? 'bg-amber-400 border-amber-400 text-black'
                  : 'bg-neutral-800 border-white/30 text-white/60 hover:text-white'
              }`}
            >
              <PinIcon filled={pinned} />
            </button>
          </div>
        )}
      </header>

      {open && (
        <SummonerModal
          data={dialogData}
          loading={loading}
          revalidating={revalidating}
          consulta={isConsulta}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
