import { type AgentBrief, EMPTY_PROFILE } from '@capricorn/agents'

/** Resumo da Capri que a nuvem manda no `chat.message` dos specs. */
export const CAPRI_BRIEF: AgentBrief = {
  agentId: 'a1',
  name: 'Capri',
  roleId: 'board.director',
  roleTitle: 'Diretora',
  sector: 'board',
  responsibilities: ['Coordena e acompanha os agentes'],
  personality: null,
  rank: 'legend',
  modelId: 'sonnet-5.5',
  workModelId: 'sonnet-5.5',
  squadName: null,
  squadLeaderName: null,
  profile: EMPTY_PROFILE,
}
