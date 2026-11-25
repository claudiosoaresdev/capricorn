/**
 * Ícones dos agentes: 16 rostos × 2 esquemas (A = rosto verde sobre vermelho,
 * B = rosto vermelho sobre verde). Arquivos em `assets/agent-icons/agente-NN-a|b.svg`,
 * exportados como `@capricorn/design-tokens/agent-icons/<arquivo>`.
 *
 * Regra: o rosto é sorteado na contratação e gravado no agente; depois nunca muda.
 * `agentIconFor` dá um sorteio estável a partir do id, para quando ainda não há um gravado.
 */

export const AGENT_FACES = 16

export type AgentIconScheme = 'a' | 'b'

export interface AgentIcon {
  /** 1–16 */
  face: number
  scheme: AgentIconScheme
  /** Nome do arquivo, ex.: `agente-07-b.svg` */
  file: string
}

export function agentIcon(face: number, scheme: AgentIconScheme): AgentIcon {
  if (!Number.isInteger(face) || face < 1 || face > AGENT_FACES) {
    throw new RangeError(
      `face deve ser um inteiro de 1 a ${AGENT_FACES}, recebido ${face}`,
    )
  }
  return {
    face,
    scheme,
    file: `agente-${String(face).padStart(2, '0')}-${scheme}.svg`,
  }
}

/** Os 32 ícones, na ordem do guia (A primeiro). */
export const agentIcons: readonly AgentIcon[] = (['a', 'b'] as const).flatMap(
  (scheme) =>
    Array.from({ length: AGENT_FACES }, (_, i) => agentIcon(i + 1, scheme)),
)

/** FNV-1a 32 bits: estável entre execuções e plataformas. */
function hash(value: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Sorteio estável de rosto e esquema a partir do id do agente. */
export function agentIconFor(agentId: string): AgentIcon {
  const index = hash(agentId) % agentIcons.length
  return agentIcons[index] as AgentIcon
}

/**
 * Tamanho de exibição → forma. Ícone a partir de 18 px; abaixo disso, monograma.
 * (Sem ícone gravado, o app usa o monograma em qualquer tamanho.)
 * 96 = quadrado raio 16 (rank up, perfil grande); 56 e 40 = círculo com anel na cor
 * do rank; 18–39 = círculo sem anel.
 */
export function agentIconShape(
  size: number,
): 'square' | 'ring' | 'circle' | 'monogram' {
  if (size < 18) return 'monogram'
  if (size < 40) return 'circle'
  if (size < 96) return 'ring'
  return 'square'
}
