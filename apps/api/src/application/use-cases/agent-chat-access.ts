import { AuthError } from '@capricorn/auth'
import { type PersonAbility, subject } from '@capricorn/authz'
import type {
  AgentRecord,
  AgentRepository,
  ChatRepository,
  ProjectRecord,
  ProjectRepository,
  ProjectRunnerRepository,
  RunRecord,
  RunRepository,
} from '@capricorn/database'

import type { RunHub } from '../services/run-hub.js'

/** O chat de uma pessoa com um agente num projeto: a URL `…/projects/:projectId/agents/:agentId`. */
export interface AgentChatInput {
  readonly ability: PersonAbility
  readonly userId: string
  readonly companyId: string
  readonly projectId: string
  readonly agentId: string
}

export interface AgentChatAccessDeps {
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
  readonly agents: Pick<AgentRepository, 'findById'>
}

/**
 * Projeto e agente da URL, se a pessoa pode ler o projeto e os dois são da empresa da URL.
 * Sem acesso, de outra empresa ou inexistente dão o mesmo 404: não revela o que existe.
 */
export async function openAgentChat(
  deps: AgentChatAccessDeps,
  input: AgentChatInput,
): Promise<{ project: ProjectRecord; agent: AgentRecord }> {
  const readable = input.ability.can(
    'read',
    subject('Project', { id: input.projectId }),
  )
  const [project] = readable
    ? await deps.projects.findManyByIds([input.projectId])
    : []
  if (project?.companyId !== input.companyId) {
    throw new AuthError('not_found', 'Projeto não encontrado.')
  }
  const agent = await deps.agents.findById(input.agentId)
  if (agent?.companyId !== input.companyId) {
    throw new AuthError('not_found', 'Agente não encontrado.')
  }
  return { project, agent }
}

export interface OwnRunDeps extends AgentChatAccessDeps {
  readonly runs: Pick<RunRepository, 'findById'>
  readonly chats: Pick<ChatRepository, 'findByKey'>
}

/**
 * A execução `runId`, se é deste projeto e agente e do chat da própria pessoa (o chat é por
 * pessoa e agente: ninguém acompanha nem cancela a execução de outra pessoa). Senão, 404.
 * Execução sem chat (tarefa de plano ou resposta no feed) nunca é do chat: 404 — ela é
 * acompanhada pelo painel do plano e cancelada por "Cancelar plano".
 */
export async function findOwnRun(
  deps: OwnRunDeps,
  input: AgentChatInput & { readonly runId: string },
): Promise<RunRecord> {
  await openAgentChat(deps, input)
  const run = await deps.runs.findById(input.runId)
  const chat =
    run?.projectId === input.projectId &&
    run.agentId === input.agentId &&
    run.chatId !== null
      ? await deps.chats.findByKey({
          projectId: input.projectId,
          agentId: input.agentId,
          userId: input.userId,
        })
      : null
  if (!run || chat?.id !== run.chatId) {
    throw new AuthError('not_found', 'Execução não encontrada.')
  }
  return run
}

export interface RunnerOfProjectDeps {
  readonly projectRunners: Pick<ProjectRunnerRepository, 'findByProject'>
  readonly hub: Pick<RunHub, 'isOnline'>
}

/** O runner que atende o projeto (`null` se nenhum computador abriu o projeto) e se está ligado. */
export async function runnerOfProject(
  deps: RunnerOfProjectDeps,
  projectId: string,
): Promise<{ runnerId: string | null; online: boolean }> {
  const link = await deps.projectRunners.findByProject(projectId)
  if (!link) return { runnerId: null, online: false }
  return { runnerId: link.runnerId, online: deps.hub.isOnline(link.runnerId) }
}
