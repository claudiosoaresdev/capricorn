import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'

let spendSequence = 0

/**
 * Uma execução já cobrada: `usd` no `costUsd`, criada em `at` (padrão: 27/11/2026, meio-dia
 * em São Paulo), no squad dado (`null`: sem squad, como a Capri).
 */
export function seedSpend(
  repos: InMemoryAgentRepositories,
  spend: {
    usd: number
    squadId?: string | null
    agentId?: string
    companyId?: string
    at?: Date
  },
): void {
  const id = `spend-${++spendSequence}`
  repos.data.runs.set(id, {
    id,
    companyId: spend.companyId ?? 'acme',
    projectId: 'p1',
    agentId: spend.agentId ?? 'agent-1',
    chatId: 'chat-spend',
    taskId: null,
    threadId: null,
    taskRole: null,
    squadId: spend.squadId ?? null,
    status: 'completed',
    error: null,
    sessionId: null,
    resultText: null,
    costUsd: spend.usd,
    inputTokens: 0,
    outputTokens: 0,
    createdAt: spend.at ?? new Date('2026-11-27T15:00:00Z'),
    finishedAt: null,
  })
}

/** Empresas com nome e fuso (o repositório do auth não tem o fuso; o do banco tem). */
export function companiesOf(
  ...companies: { id: string; name: string; timeZone?: string }[]
) {
  return {
    async findById(id: string) {
      const found = companies.find((c) => c.id === id)
      return found ? { ...found, createdAt: new Date(0) } : null
    },
  }
}
