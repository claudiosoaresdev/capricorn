import {
  type AgentBrief,
  type AgentRole,
  EMPTY_PROFILE,
  findCatalogRole,
} from '@capricorn/agents'

const CAPRI_ROLE = findCatalogRole('board.director') as AgentRole
const CAPRI_MODEL_ID = 'sonnet-5.5'

/**
 * Resumo do agente no `chat.message`, por enquanto sempre o da Capri (a única contratada até o
 * marco 2), montado com o id e o nome gravados. O resumo pela ficha de cada agente vem depois.
 */
export function capriBrief(agent: { id: string; name: string }): AgentBrief {
  return {
    agentId: agent.id,
    name: agent.name,
    roleId: CAPRI_ROLE.id,
    roleTitle: CAPRI_ROLE.title,
    sector: CAPRI_ROLE.sector,
    responsibilities: CAPRI_ROLE.responsibilities,
    personality: null,
    rank: 'legend',
    modelId: CAPRI_MODEL_ID,
    workModelId: CAPRI_MODEL_ID,
    squadName: null,
    profile: EMPTY_PROFILE,
  }
}
