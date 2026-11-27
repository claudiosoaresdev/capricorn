import { AuthError } from '@capricorn/auth'
import type {
  AgentRepository,
  AuditEventRecord,
  AuditEventRepository,
} from '@capricorn/database'

import { AGENT_NOT_FOUND, type PersonNames } from './agent-detail.js'

export interface ListAgentEventsDeps {
  readonly agents: Pick<AgentRepository, 'findById'>
  readonly auditEvents: Pick<AuditEventRepository, 'listBySubject'>
  readonly users: PersonNames
}

export interface AgentEventItem {
  action: string
  /** Quem fez: a pessoa ou o agente; `null` para o sistema (ou quem não existe mais). */
  actorName: string | null
  at: Date
  metadata: Record<string, unknown> | null
}

/** A linha do tempo do agente na ficha: os eventos de auditoria dele, do mais novo ao mais antigo. */
export class ListAgentEvents {
  constructor(private readonly deps: ListAgentEventsDeps) {}

  async execute(input: {
    companyId: string
    agentId: string
    limit: number
  }): Promise<AgentEventItem[]> {
    const agent = await this.deps.agents.findById(input.agentId)
    if (agent?.companyId !== input.companyId) {
      throw new AuthError('not_found', AGENT_NOT_FOUND)
    }
    const events = await this.deps.auditEvents.listBySubject(
      input.companyId,
      'Agent',
      input.agentId,
      input.limit,
    )
    const names = await this.actorNames(input.companyId, events)
    return events.map((event) => ({
      action: event.action,
      actorName:
        event.actorId === null
          ? null
          : (names.get(`${event.actorType}:${event.actorId}`) ?? null),
      at: event.createdAt,
      metadata: event.metadata,
    }))
  }

  /** Nome de cada ator, buscado uma vez só; agente de outra empresa não aparece. */
  private async actorNames(
    companyId: string,
    events: readonly AuditEventRecord[],
  ): Promise<Map<string, string | null>> {
    const names = new Map<string, string | null>()
    for (const { actorType, actorId } of events) {
      const key = `${actorType}:${actorId}`
      if (actorId === null || actorType === 'system' || names.has(key)) {
        continue
      }
      if (actorType === 'person') {
        names.set(key, (await this.deps.users.findById(actorId))?.name ?? null)
      } else {
        const agent = await this.deps.agents.findById(actorId)
        names.set(key, agent?.companyId === companyId ? agent.name : null)
      }
    }
    return names
  }
}
