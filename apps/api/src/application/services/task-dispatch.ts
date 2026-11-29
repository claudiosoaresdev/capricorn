import {
  buildTaskPrompt,
  PLAN_BRANCH_PREFIX,
  planCommitMessage,
  type TaskAssignCommand,
  type TaskPromptInput,
  type TaskRunRole,
} from '@capricorn/agents'
import type {
  AgentRepository,
  AgentRoleRepository,
  AgentTransactionRepositories,
  FeedRepository,
  PlanRecord,
  PlanRepository,
  PostRecord,
  RunRepository,
  TaskRecord,
  TeamRepository,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import {
  runnerOfProject,
  type RunnerOfProjectDeps,
} from '../use-cases/agent-chat-access.js'
import { type PersonNames, roleOf } from '../use-cases/agent-detail.js'
import { PROJECT_WITHOUT_RUNNER_MESSAGE } from '../use-cases/send-chat-message.use-case.js'
import { loadTeamViews, type TeamView } from '../use-cases/team-view.js'
import {
  buildBrief,
  ROLE_FALLBACK_TITLE,
  squadLeaderNameOf,
} from './agent-brief.js'
import {
  type AgentPermissionsDeps,
  permissionsFor,
} from './agent-permissions.js'
import { fichaPathOf } from './plan-draft.js'
import type { RunHub } from './run-hub.js'

/** Quantos posts da thread vão no pedido de uma resposta (`reply`). */
export const REPLY_THREAD_SIZE = 20
/** Quantos posts da thread o líder lê para achar os relatos da rodada (`review`). */
export const REVIEW_POSTS_LIMIT = 200
/** Quem assina um post do sistema no pedido de resposta. */
export const SYSTEM_AUTHOR = 'Sistema'
/** Plano e tarefa do pedido de uma resposta na Geral (fora de plano). */
const GENERAL_PLAN = { title: 'Feed do projeto', summary: '' }
const GENERAL_TASK = { n: 0, title: 'Geral', acceptance: '' }

/** Motivo da falha quando quem faria o passo saiu (da empresa, ou foi desligado). */
export const agentGoneReason = (name: string | null) =>
  `${name ?? 'O agente'} não está mais no squad.`

/** O agente do passo não existe mais ou não é da empresa do plano: o passo falha. */
export class AgentGoneError extends Error {
  constructor(readonly agentName: string | null) {
    super(agentGoneReason(agentName))
  }
}

export interface TaskDispatchDeps
  extends RunnerOfProjectDeps, AgentPermissionsDeps {
  readonly agents: Pick<AgentRepository, 'findDetail'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById' | 'listByCompany'>
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly runs: Pick<RunRepository, 'findById'>
  readonly plans: Pick<PlanRepository, 'listByProject'>
  readonly feed: Pick<FeedRepository, 'listPosts'>
  /** Nome de quem escreveu na thread (pedido de resposta). */
  readonly users: PersonNames
  readonly transaction: AgentRepositories['transaction']
  readonly hub: Pick<RunHub, 'isOnline' | 'send'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export interface DispatchInput {
  readonly projectId: string
  /** `null` só no `reply` da Geral (sem plano: sem worktree). */
  readonly plan: PlanRecord | null
  /** A tarefa (ou subtarefa) do passo, como está agora; `null` só no `reply` da Geral. */
  readonly task: TaskRecord | null
  readonly threadId: string | null
  readonly role: TaskRunRole
  readonly agentId: string
  /** Retoma a sessão do Claude Code da tarefa (`resumeSessionId`); sem sessão, começa outra. */
  readonly resume: boolean
  readonly note: string | null
  /**
   * Só o "Retomar e pedir de novo" depois de um pedido expirado (Task 15): o pedido avisa que o
   * anterior expirou. Nova tentativa e crédito de volta não mexem nisto.
   */
  readonly resumedAfterExpiry?: boolean
}

/** O despacho montado (leituras feitas), pronto para gravar numa transação e entregar. */
export interface PreparedDispatch {
  readonly runId: string
  readonly runnerId: string
  readonly companyId: string
  readonly input: DispatchInput
  readonly squadId: string | null
  readonly command: TaskAssignCommand
}

/** A tarefa já tem outra execução atual: ninguém despacha duas vezes o mesmo passo. */
export class DispatchConflictError extends Error {
  constructor(taskId: string) {
    super(`a tarefa ${taskId} já tem uma execução`)
  }
}

/**
 * Lê tudo o que o `task.assign` leva, como está agora: o resumo do agente (sem contratação nem
 * planejamento), as permissões, o pedido (`buildTaskPrompt`), a worktree do plano e o runner do
 * projeto. Projeto sem computador → 409 `project_without_runner`; agente que sumiu (ou é de
 * outra empresa que a do plano) → `AgentGoneError`.
 */
export async function prepareDispatch(
  deps: TaskDispatchDeps,
  input: DispatchInput,
): Promise<PreparedDispatch> {
  const { runnerId } = await runnerOfProject(deps, input.projectId)
  if (runnerId === null) {
    throw new ConflictError(
      'project_without_runner',
      PROJECT_WITHOUT_RUNNER_MESSAGE,
    )
  }
  const detail = await deps.agents.findDetail(input.agentId)
  if (!detail) throw new AgentGoneError(null)
  if (input.plan && detail.companyId !== input.plan.companyId) {
    throw new AgentGoneError(detail.name)
  }
  const teams = await loadTeamViews(deps, detail.companyId)
  // tarefa de plano não leva `hiring` nem `planning` (o runner descartaria os dois)
  const agent = buildBrief(detail, await roleOf(deps.agentRoles, detail), {
    squadLeaderName: squadLeaderNameOf(teams, detail.squadId),
  })
  const permissions = await permissionsFor(deps, {
    agentId: detail.id,
    rank: detail.rank,
    projectId: input.projectId,
  })
  const squad =
    input.role === 'distribute' ? squadOf(teams, input.task!.squadId) : null
  const runId = deps.ids.next()
  const { plan, task } = input
  const prompt = await promptOf(deps, input, squad)
  const command: TaskAssignCommand = {
    id: deps.ids.next(),
    type: 'task.assign',
    payload: {
      type: 'task.assign',
      runId,
      projectId: input.projectId,
      agentId: detail.id,
      planId: plan?.id ?? null,
      taskId: task?.id ?? null,
      threadId: input.threadId,
      role: input.role,
      prompt: buildTaskPrompt(prompt),
      agent,
      permissions,
      workspace: plan
        ? {
            slug: plan.slug,
            branch: PLAN_BRANCH_PREFIX + plan.slug,
            // a tarefa de cima pelo número; o título é o do passo (o da subtarefa, se for)
            commitMessage: planCommitMessage(
              plan.title,
              prompt.task.n,
              prompt.subtask?.title ?? prompt.task.title,
            ),
          }
        : null,
      resumeSessionId: input.resume ? (task?.sessionId ?? null) : null,
      squadMembers:
        squad?.members.map(({ agentId, name }) => ({ agentId, name })) ?? [],
    },
  }
  return {
    runId,
    runnerId,
    companyId: detail.companyId,
    input,
    squadId: detail.squadId,
    command,
  }
}

/**
 * Grava o despacho na transação: a execução (`chatId` nulo, tarefa, thread, papel e o squad do
 * agente agora), a tarefa ocupada por ela (menos no `reply`, que nunca ocupa a tarefa) e o
 * `task.assign` na fila do runner. Tarefa que já tem execução atual → `DispatchConflictError`
 * (a transação inteira volta).
 */
export async function writeDispatch(
  tx: AgentTransactionRepositories,
  prepared: PreparedDispatch,
  now: Date,
): Promise<void> {
  const { input, runId, command } = prepared
  await tx.runs.create({
    id: runId,
    companyId: prepared.companyId,
    projectId: input.projectId,
    agentId: input.agentId,
    chatId: null,
    taskId: input.task?.id ?? null,
    threadId: input.threadId,
    taskRole: input.role,
    squadId: prepared.squadId,
  })
  if (input.task && input.role !== 'reply') {
    const taken = await tx.plans.updateTask(
      input.task.id,
      { currentRunId: runId },
      { currentRunId: null },
    )
    if (!taken) throw new DispatchConflictError(input.task.id)
  }
  // na fila antes de enviar: se o runner cair, ele recebe de novo ao reconectar (mesmo runId)
  await tx.cloudCommands.enqueue({
    id: command.id,
    runnerId: prepared.runnerId,
    type: command.type,
    payload: command.payload,
    createdAt: now,
  })
}

/** Entrega na hora se o runner está ligado; senão o comando espera na fila ("Na fila"). */
export function deliverDispatch(
  deps: Pick<TaskDispatchDeps, 'hub'>,
  prepared: PreparedDispatch,
): boolean {
  return deps.hub.send(prepared.runnerId, prepared.command)
}

/**
 * Despacha um passo do plano (ou uma resposta no feed): monta, grava numa transação só (execução,
 * tarefa ocupada e comando na fila) e entrega se o runner está ligado. Cada despacho é uma
 * execução nova (`runId` novo): o runner ignora um `runId` que já conhece.
 */
export async function dispatchTask(
  deps: TaskDispatchDeps,
  input: DispatchInput,
): Promise<{ runId: string }> {
  const prepared = await prepareDispatch(deps, input)
  await deps.transaction((tx) => writeDispatch(tx, prepared, deps.clock.now()))
  deliverDispatch(deps, prepared)
  return { runId: prepared.runId }
}

type PromptSquad = NonNullable<TaskPromptInput['squad']>

/** O squad da tarefa com quem pode receber subtarefa; `null` se o squad sumiu. */
function squadOf(
  teams: readonly TeamView[],
  squadId: string | null,
): PromptSquad | null {
  const squad = teams
    .flatMap((team) => team.squads)
    .find((s) => s.id === squadId)
  if (!squad) return null
  return {
    name: squad.name,
    members: squad.agents.map((agent) => ({
      agentId: agent.id,
      name: agent.name,
      roleTitle: agent.roleTitle ?? ROLE_FALLBACK_TITLE,
      rank: agent.rank,
    })),
  }
}

async function promptOf(
  deps: TaskDispatchDeps,
  input: DispatchInput,
  squad: PromptSquad | null,
): Promise<TaskPromptInput> {
  const { plan, task, role } = input
  const tasks =
    plan && task && (task.parentId !== null || role === 'review')
      ? (await deps.plans.listByProject(input.projectId)).find(
          (p) => p.id === plan.id,
        )!.tasks
      : []
  // subtarefa: o pedido traz a tarefa da mãe (a mãe some só junto com as filhas)
  const top = task?.parentId ? tasks.find((t) => t.id === task.parentId)! : task
  return {
    role,
    plan: plan ? { title: plan.title, summary: plan.summary } : GENERAL_PLAN,
    task: top
      ? { n: top.n, title: top.title, acceptance: top.acceptance }
      : GENERAL_TASK,
    subtask:
      task?.parentId != null
        ? { title: task.title, detail: task.detail }
        : null,
    squad,
    reports: role === 'review' ? await reportsOf(deps, input, tasks) : [],
    note: input.note,
    thread: role === 'reply' ? await threadOf(deps, input.threadId) : [],
    // o Documentar sempre leva a ficha do plano
    fichaPath: role === 'document' ? fichaPathOf(plan!.slug) : null,
    resumed: input.resumedAfterExpiry ?? false,
  }
}

/** Os relatos (`report`) das subtarefas desta rodada, na thread da tarefa. */
async function reportsOf(
  deps: TaskDispatchDeps,
  input: DispatchInput,
  tasks: readonly TaskRecord[],
): Promise<TaskPromptInput['reports']> {
  const mother = input.task!
  const round = new Map(
    tasks
      .filter((t) => t.parentId === mother.id && t.round === mother.reworks)
      .map((t) => [t.id, t]),
  )
  // a revisão é de uma tarefa de plano: sempre tem a thread da tarefa
  const posts = await deps.feed.listPosts(input.threadId!, {
    limit: REVIEW_POSTS_LIMIT,
  })
  const reports: TaskPromptInput['reports'] = []
  for (const post of posts) {
    if (post.type !== 'report' || post.runId === null) continue
    const run = await deps.runs.findById(post.runId)
    const subtask = run?.taskId ? round.get(run.taskId) : undefined
    if (!subtask) continue
    reports.push({
      by: await authorName(deps, post),
      title: subtask.title,
      text: post.text,
    })
  }
  return reports
}

/** Os últimos posts da thread, com quem escreveu. */
async function threadOf(
  deps: TaskDispatchDeps,
  threadId: string | null,
): Promise<TaskPromptInput['thread']> {
  // a resposta é sempre numa thread (a da tarefa ou a Geral)
  const posts = await deps.feed.listPosts(threadId!, {
    limit: REPLY_THREAD_SIZE,
  })
  const lines: TaskPromptInput['thread'] = []
  for (const post of posts) {
    lines.push({ by: await authorName(deps, post), text: post.text })
  }
  return lines
}

async function authorName(
  deps: TaskDispatchDeps,
  post: PostRecord,
): Promise<string> {
  if (post.authorAgentId !== null) {
    const agent = await deps.agents.findDetail(post.authorAgentId)
    return agent?.name ?? ROLE_FALLBACK_TITLE
  }
  if (post.authorUserId !== null) {
    const person = await deps.users.findById(post.authorUserId)
    return person?.name ?? post.authorUserId
  }
  return SYSTEM_AUTHOR
}
