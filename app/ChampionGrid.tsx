'use client'

// ----------------------------------------------------------------
// Grade com TODOS os campeões (usada na home). Tem busca por nome,
// filtro por classe (multi-seleção, modo "E") e por dificuldade
// (seleção única), e abre o ChampionModal ao clicar num campeão.
// Os dados já vêm prontos do banco (via app/page.tsx) — este
// componente só filtra e exibe, não busca nada.
// ----------------------------------------------------------------

import { useState } from 'react'
import ChampionModal from './ChampionModal'

// Formato de cada campeão como ele chega do banco (ver app/page.tsx).
type Champion = {
  name: string
  slug: string
  riot_id: string
  difficulty: number
  classes: string[]
  tip?: string | null
  roles?: string[]
}

// Chave salva no banco (sem acento) -> rótulo exibido na tela.
const CLASS_LABELS: Record<string, string> = {
  assassino: 'Assassino',
  guerreiro: 'Guerreiro',
  mago: 'Mago',
  atirador: 'Atirador',
  suporte: 'Suporte',
  tanque: 'Tanque',
}

// Dificuldade é um número (1-3) no banco; aqui só o rótulo pra exibir.
const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Fácil',
  2: 'Médio',
  3: 'Difícil',
}

// Remove acentos e caixa pra comparar nomes (ex: "kai'sa" casa com "Kai'Sa")
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export default function ChampionGrid({
  champions,
  version,
}: {
  champions: Champion[]
  version: string
}) {
  const [query, setQuery] = useState('')
  const [activeClasses, setActiveClasses] = useState<string[]>([])
  const [activeDifficulty, setActiveDifficulty] = useState<number | null>(null)
  const [selected, setSelected] = useState<Champion | null>(null) // campeão com modal aberto

  // Só mostra botão de classe/dificuldade se existir pelo menos 1 campeão
  // com aquele valor — evita filtro que sempre daria lista vazia.
  const availableClasses = Object.keys(CLASS_LABELS).filter((cls) =>
    champions.some((c) => c.classes.includes(cls))
  )

  const availableDifficulties = Object.keys(DIFFICULTY_LABELS)
    .map(Number)
    .filter((d) => champions.some((c) => c.difficulty === d))

  const normalizedQuery = normalize(query.trim())

  // Aplica os 3 filtros em conjunto (E lógico entre eles).
  const filtered = champions.filter((c) => {
    const matchesQuery =
      normalizedQuery === '' || normalize(c.name).includes(normalizedQuery)
    // Classes em modo "E": o campeão precisa ter TODAS as classes marcadas
    const matchesClasses =
      activeClasses.length === 0 ||
      activeClasses.every((cls) => c.classes.includes(cls))
    const matchesDifficulty =
      activeDifficulty === null || c.difficulty === activeDifficulty
    return matchesQuery && matchesClasses && matchesDifficulty
  })

  // Liga/desliga uma classe no filtro (multi-seleção).
  function toggleClass(cls: string) {
    setActiveClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    )
  }

  const hasActiveFilters =
    query !== '' || activeClasses.length > 0 || activeDifficulty !== null

  function clearFilters() {
    setQuery('')
    setActiveClasses([])
    setActiveDifficulty(null)
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Busca + filtros, todos na mesma linha */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar campeão..."
          className="w-48 px-3 py-1 rounded-md bg-white/5 border border-white/20 text-sm outline-none focus:border-white/50"
        />

        {availableClasses.map((cls) => (
          <button
            key={cls}
            onClick={() => toggleClass(cls)}
            className={`px-3 py-1 rounded-full text-sm border ${
              activeClasses.includes(cls)
                ? 'bg-white text-black border-white'
                : 'border-white/30 text-white/70'
            }`}
          >
            {CLASS_LABELS[cls]}
          </button>
        ))}

        {/* ml-auto no primeiro empurra o grupo de dificuldade pra direita,
            separando visualmente das classes */}
        {availableDifficulties.map((d, i) => (
          <button
            key={d}
            onClick={() =>
              setActiveDifficulty((prev) => (prev === d ? null : d))
            }
            className={`px-3 py-1 rounded-full text-sm border ${
              i === 0 ? 'ml-auto' : ''
            } ${
              activeDifficulty === d
                ? 'bg-white text-black border-white'
                : 'border-white/30 text-white/70'
            }`}
          >
            {DIFFICULTY_LABELS[d]}
          </button>
        ))}

        {/* X que limpa todos os filtros de uma vez; fica desabilitado (e
            acinzentado) quando não há nenhum filtro ativo */}
        <button
          onClick={clearFilters}
          disabled={!hasActiveFilters}
          aria-label="Limpar filtros"
          title="Limpar filtros"
          className={`p-2 rounded-full border transition-colors ${
            hasActiveFilters
              ? 'border-white/30 text-white/80 hover:bg-white/10 cursor-pointer'
              : 'border-white/10 text-white/20 cursor-not-allowed'
          }`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      {/* Grade de campeões — já filtrada pelos 3 critérios acima */}
      <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(6rem,1fr))]">
        {filtered.map((champ) => (
          <button
            key={champ.name}
            onClick={() => setSelected(champ)}
            className="text-left cursor-pointer"
          >
            <img
              src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${champ.riot_id}.png`}
              alt={champ.name}
              className="w-full rounded"
            />
            <p className="text-center text-sm">{champ.name}</p>
          </button>
        ))}
      </div>

      {/* Filtro combinado não achou nada */}
      {filtered.length === 0 && (
        <p className="text-sm text-white/60">
          Nenhum campeão encontrado com esses filtros.
        </p>
      )}

      {/* Modal com detalhes do campeão clicado (habilidades, dica, rotas) */}
      {selected && (
        <ChampionModal
          name={selected.name}
          slug={selected.slug}
          riotId={selected.riot_id}
          version={version}
          tip={selected.tip}
          roles={selected.roles}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
