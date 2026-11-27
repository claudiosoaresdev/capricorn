import type {
  AgentDetail,
  AgentEventItem,
  AgentHistoryItem,
  AgentModel,
  AgentRank,
} from '@/lib/api/types'

/** Dados de teste da ficha do agente. */

const LEVEL: Record<AgentRank, number> = {
  recruit: 1,
  operator: 2,
  specialist: 3,
  elite: 4,
  legend: 5,
}

/** Os três modelos, travados acima do rank (como a API devolve). */
export function modelsFor(rank: AgentRank): AgentModel[] {
  const all: Omit<AgentModel, 'locked'>[] = [
    {
      id: 'haiku-5.5',
      label: 'haiku-5.5',
      cliAlias: 'haiku',
      minRank: 'recruit',
    },
    {
      id: 'sonnet-5.5',
      label: 'sonnet-5.5',
      cliAlias: 'sonnet',
      minRank: 'operator',
    },
    { id: 'opus-5.5', label: 'opus-5.5', cliAlias: 'opus', minRank: 'elite' },
  ]
  return all.map((model) => ({
    ...model,
    locked: LEVEL[model.minRank] > LEVEL[rank],
  }))
}

export const agentDetail = (over: Partial<AgentDetail> = {}): AgentDetail => ({
  id: 'a1',
  name: 'Iara',
  iconFace: 3,
  iconScheme: 'a',
  rank: 'recruit',
  rankLocked: false,
  role: {
    id: 'marketing.campaign-strategist',
    title: 'Estrategista de campanha',
    sector: 'marketing',
    summary: 'Planeja a campanha.',
    responsibilities: ['Briefing'],
    canLeadSquad: true,
  },
  squad: { id: 's1', name: 'Squad Lançamentos' },
  personality: {
    tone: 'warm',
    pace: 'concise',
    stance: 'cautious',
    reporting: 'bullets',
    blurb: 'Fala com calma e manda o resumo em tópicos.',
  },
  modelId: 'haiku-5.5',
  workModelId: 'haiku-5.5',
  models: modelsFor('recruit'),
  score: null,
  tasksDone: 3,
  hiredAt: '2026-11-27T12:00:00.000Z',
  hiredBy: { name: 'Claudio' },
  memory: {
    profile: {
      company: ['Campanha de dezembro é a prioridade do squad.'],
      people: [],
      work: [],
    },
    updatedAt: '2026-11-27T10:00:00.000Z',
  },
  canEdit: true,
  ...over,
})

export const historyItem = (
  over: Partial<AgentHistoryItem> = {},
): AgentHistoryItem => ({
  chatId: 'ch1',
  projectId: 'p1',
  projectName: 'web-app',
  personName: 'Claudio',
  lastMessage: 'Ok, mando o print junto.',
  at: '2026-11-27T11:00:00.000Z',
  ...over,
})

export const agentEvent = (
  over: Partial<AgentEventItem> = {},
): AgentEventItem => ({
  action: 'agent.hired',
  actorName: 'Claudio',
  at: '2026-11-27T12:00:00.000Z',
  metadata: null,
  ...over,
})
