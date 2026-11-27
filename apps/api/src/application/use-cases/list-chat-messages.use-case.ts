import type {
  AgentRepository,
  ChatMessageRecord,
  ChatMessageRepository,
  ChatRepository,
} from '@capricorn/database'

import {
  type AgentChatAccessDeps,
  type AgentChatInput,
  openAgentChat,
  runnerOfProject,
  type RunnerOfProjectDeps,
} from './agent-chat-access.js'

export interface ListChatMessagesDeps
  extends AgentChatAccessDeps, RunnerOfProjectDeps {
  readonly agents: Pick<AgentRepository, 'findById' | 'countByCompany'>
  readonly chats: Pick<ChatRepository, 'findByKey'>
  readonly chatMessages: Pick<ChatMessageRepository, 'listByChat'>
}

export interface ChatMessageView {
  readonly id: string
  readonly role: ChatMessageRecord['role']
  readonly text: string
  readonly status: ChatMessageRecord['status']
  readonly runId?: string
  readonly createdAt: Date
}

export interface ListChatMessagesResult {
  readonly messages: ChatMessageView[]
  /** `null`: o projeto ainda não tem computador ligado a ele. */
  readonly runner: {
    readonly online: boolean
    /** Agentes da empresa parados com o computador do projeto desligado (0 se ligado). */
    readonly stoppedAgents: number
  } | null
}

/**
 * As últimas `limit` mensagens do chat da pessoa com o agente, da mais antiga para a mais
 * nova, e o estado do computador do projeto ("Computador desligado · N agentes parados";
 * `null` se o projeto não tem computador).
 * Não cria o chat: sem mensagens ainda, a lista vem vazia.
 */
export class ListChatMessages {
  constructor(private readonly deps: ListChatMessagesDeps) {}

  async execute(
    input: AgentChatInput & { readonly limit: number },
  ): Promise<ListChatMessagesResult> {
    const { project } = await openAgentChat(this.deps, input)
    const chat = await this.deps.chats.findByKey({
      projectId: input.projectId,
      agentId: input.agentId,
      userId: input.userId,
    })
    const records = chat
      ? await this.deps.chatMessages.listByChat(chat.id, input.limit)
      : []
    const { runnerId, online } = await runnerOfProject(this.deps, project.id)
    const runner =
      runnerId === null
        ? null
        : {
            online,
            stoppedAgents: online
              ? 0
              : await this.deps.agents.countByCompany(project.companyId),
          }
    return {
      messages: records.map(({ id, role, text, status, runId, createdAt }) => ({
        id,
        role,
        text,
        status,
        ...(runId !== null && { runId }),
        createdAt,
      })),
      runner,
    }
  }
}
