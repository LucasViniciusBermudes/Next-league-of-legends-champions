// ----------------------------------------------------------------
// Ajuste fino da posição do splash no hero (CSS object-position).
//
// A imagem principal já é o splash CENTRALIZADO da Riot (enquadrado
// pra manter o campeão no quadro), então a maioria dos campeões não
// precisa de nada daqui. Use os overrides só se algum caso específico
// ainda cortar feio.
//
// Formato: 'X% Y%' — X: 0% = esquerda, 100% = direita
//                    Y: 0% = topo,     100% = fundo
//
// Com o `npm run dev` rodando, mexa no valor, salve e a página
// atualiza na hora.
// ----------------------------------------------------------------

export const DEFAULT_SPLASH_POSITION = '50% 20%' // usado quando o campeão não tem override

export const SPLASH_POSITION_OVERRIDES: Record<string, string> = {
  // Exemplos:
  // Ambessa: '50% 10%',   // sobe o foco (mostra mais o topo)
  // Jhin: '50% 35%',      // desce o foco
  // Aatrox: '35% 20%',    // dá pra mexer no X também
}

// Posição final pra passar em style={{ objectPosition: ... }}.
export function splashPosition(riotId: string): string {
  return SPLASH_POSITION_OVERRIDES[riotId] ?? DEFAULT_SPLASH_POSITION
}
