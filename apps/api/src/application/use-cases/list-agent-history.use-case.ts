import { AuthError } from '@capricorn/auth'
import { type PersonAbility, subject } from '@capricorn/authz'
import type { AgentRepository, ChatRepository } from '@capricorn/database'

import { AGENT_NOT_FOUND } from './agent-detail.js'

export interface ListAgentHistoryDeps {
  readonly agents: Pick<AgentRepository, 'findById'>
  readonly chats: Pick<ChatRepository, 'listByAgent'>
}

export interface AgentHistoryItem {
  chatId: string
  projectId: string
  projectName: string
  personName: string
  lastMessage: string
  at: Date
}

/**
 * Os chats do agente na ficha, da conversa mais recente para a mais antiga. Quem lê todos os
 * projetos (Dono, Admin) vê todos; o membro, só os dos projetos dele.
 */
export class ListAgentHistory {
  constructor(private readonly deps: ListAgentHistoryDeps) {}

  async execute(input: {
    ability: PersonAbility
    /** Os projetos do vínculo da pessoa (os únicos que o membro lê). */
    projectIds: readonly string[]
    companyId: string
    agentId: string
    limit: number
  }): Promise<AgentHistoryItem[]> {
    const agent = await this.deps.agents.findById(input.agentId)
    if (agent?.companyId !== input.companyId) {
      throw new AuthError('not_found', AGENT_NOT_FOUND)
    }
    const projectIds = readsEveryProject(input.ability)
      ? undefined
      : input.projectIds.filter((id) =>
          input.ability.can('read', subject('Project', { id })),
        )
    const chats = await this.deps.chats.listByAgent(input.agentId, {
      ...(projectIds && { projectIds }),
      limit: input.limit,
    })
    return chats.map(
      ({ chatId, projectId, projectName, userName, lastMessage, at }) => ({
        chatId,
        projectId,
        projectName,
        personName: userName,
        lastMessage,
        at,
      }),
    )
  }
}

/** Alguma regra libera ler projeto sem condição (o membro só tem a regra com os ids dele). */
const readsEveryProject = (ability: PersonAbility) =>
  ability
    .rulesFor('read', 'Project')
    .some((rule) => !rule.inverted && rule.conditions === undefined)
