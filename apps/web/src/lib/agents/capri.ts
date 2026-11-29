/** Função da Capri (Diretoria, `@capricorn/agents`): nome fixo e o chat ganha o plano. */
export const CAPRI_ROLE_ID = 'board.director'

/** O agente é a Capri (pela função da ficha). */
export const isCapri = (agent: { role: { id: string } | null }) =>
  agent.role?.id === CAPRI_ROLE_ID
