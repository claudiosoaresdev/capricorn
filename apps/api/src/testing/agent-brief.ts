import {
  type AgentBrief,
  EMPTY_PROFILE,
  findCatalogRole,
} from '@capricorn/agents'

const capri = findCatalogRole('board.director')!

/** Resumo válido de uma Capri, para os specs que só precisam de um `chat.message` qualquer. */
export const capriBriefFixture = (
  agentId: string,
  name = 'Capri',
): AgentBrief => ({
  agentId,
  name,
  roleId: capri.id,
  roleTitle: capri.title,
  sector: capri.sector,
  responsibilities: capri.responsibilities,
  personality: null,
  rank: 'legend',
  modelId: 'sonnet-5.5',
  workModelId: 'sonnet-5.5',
  squadName: null,
  squadLeaderName: null,
  profile: EMPTY_PROFILE,
})
