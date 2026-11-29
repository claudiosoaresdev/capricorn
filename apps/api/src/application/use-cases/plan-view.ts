import {
  FICHA_DIR,
  PLAN_BRANCH_PREFIX,
  type PlanStatus,
  planWorktreePath,
  type TaskKind,
  type TaskStatus,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { type PersonAbility, subject } from '@capricorn/authz'
import type {
  AgentRankName,
  AgentRoleRepository,
  ApprovalRepository,
  FeedRepository,
  PlanRepository,
  PlanWithTasks,
  ProjectRepository,
  RunActivity,
  RunEventRepository,
  TaskWithRun,
  TeamRepository,
} from '@capricorn/database'

import type { ErrorLogPort } from '../ports/outbound/error-log.port.js'
import { ROLE_FALLBACK_TITLE } from '../services/agent-brief.js'
import type { PermissionApprovalPayload } from '../services/agent-permissions.js'
import { permissionPostText } from '../services/feed-posts.js'
import { type AgentCard, loadRoleLookup, toAgentCard } from './team-view.js'

export const PROJECT_NOT_FOUND_MESSAGE = 'Projeto não encontrado.'
export const PLAN_NOT_FOUND_MESSAGE = 'Plano não encontrado.'
export const TASK_NOT_FOUND_MESSAGE = 'Tarefa não encontrada.'
export const RUN_PLANS_FORBIDDEN_MESSAGE =
  'Só quem participa do projeto mexe no plano.'
export const PLAN_NOT_AWAITING_START_MESSAGE =
  'Este plano já começou ou foi substituído.'
export const PLAN_FINISHED_MESSAGE = 'Este plano já terminou.'
export const TASK_NOT_PAUSED_MESSAGE = 'Esta tarefa não está pausada.'
export const TASK_NOT_FAILED_MESSAGE = 'Esta tarefa não falhou.'

/** Plano que não volta a andar: nada a iniciar, cancelar, retomar ou tentar de novo. */
export const FINISHED_PLAN_STATUSES: readonly PlanStatus[] = [
  'completed',
  'cancelled',
  'replaced',
]

/** Um agente como o painel do plano mostra (rosto e rank). */
export interface AgentMini {
  id: string
  name: string
  rank: AgentRankName
  iconFace: number
  iconScheme: 'a' | 'b'
}

/**
 * O que o agente da execução atual da tarefa está fazendo agora: `queued` (na fila, o agente está
 * ocupado; `at` = quando entrou) ou `working` (rodando; `summary` = a última ferramenta, como
 * "Rodando npm run build", `null` antes da primeira; `at` = quando ela começou, ou o início).
 */
export interface TaskActivity {
  agentId: string
  agentName: string
  state: 'queued' | 'working'
  summary: string | null
  at: string
}

export interface TaskView {
  id: string
  n: number
  kind: TaskKind
  title: string
  acceptance: string
  status: TaskStatus
  squad: { id: string; name: string } | null
  dependsOn: number[]
  leader: AgentMini | null
  assignee: AgentMini | null
  verifier: AgentMini | null
  attempts: number
  reworks: number
  failureReason: string | null
  /** A execução atual ainda não começou: o agente está ocupado ("Na fila"). */
  queued: boolean
  /** A execução atual na fila ou rodando (`TaskActivity`); `null` sem execução ao vivo. */
  activity: TaskActivity | null
  /** O pedido de permissão que expirou e segura o passo ("Pausado · Sem aprovação"). */
  pausedApproval: { id: string; summary: string; expiredAt: string } | null
  /** A thread da tarefa (a subtarefa fala na da mãe); `null` antes de o plano começar. */
  threadId: string | null
  /** As subtarefas da rodada atual (as de rodadas reprovadas ficam de fora). */
  subtasks: TaskView[]
}

export interface PlanView {
  id: string
  chatId: string
  proposedByRunId: string
  title: string
  summary: string
  slug: string
  branch: string
  /** A worktree do plano no computador do runner (`~/.capricorn/worktrees/<projectId>/<slug>`). */
  worktreePath: string
  status: PlanStatus
  estimateUsd: number
  estimateMinutes: number
  /** Soma das execuções das tarefas do plano. */
  costUsd: number
  /** Tarefas e subtarefas com o agente trabalhando agora (`activity.state` `working`). */
  working: number
  /** Tarefas e subtarefas com a execução na fila (`activity.state` `queued`). */
  queued: number
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  fichaPath: string
  tasks: TaskView[]
}

/** As rotas dos planos: `/companies/:companyId/projects/:projectId/plans`. */
export interface PlansInput {
  readonly ability: PersonAbility
  readonly userId: string
  readonly companyId: string
  readonly projectId: string
}

export interface PlanInput extends PlansInput {
  readonly planId: string
}

export interface TaskInput extends PlanInput {
  readonly taskId: string
}

export interface PlanViewDeps {
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
  readonly plans: Pick<PlanRepository, 'listByProject' | 'costByPlan'>
  readonly teams: Pick<TeamRepository, 'listTree' | 'findCapri'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
  readonly feed: Pick<FeedRepository, 'listThreads'>
  readonly approvals: Pick<ApprovalRepository, 'findById'>
  readonly runEvents: Pick<RunEventRepository, 'latestActivity'>
}

/**
 * Iniciar, cancelar, retomar e tentar de novo: quem pode aprovar no projeto (Dono, Admin e
 * Membro do projeto, decisão 2a).
 */
export function canRunPlans(ability: PersonAbility, projectId: string) {
  return ability.can('approve', subject('Approval', { projectId }))
}

/**
 * O projeto da URL, se a pessoa o lê e ele é da empresa da URL. Sem acesso, de outra empresa ou
 * inexistente dão o mesmo 404.
 */
export async function openProjectPlans(
  deps: Pick<PlanViewDeps, 'projects'>,
  input: PlansInput,
): Promise<void> {
  const readable = input.ability.can(
    'read',
    subject('Project', { id: input.projectId }),
  )
  const [project] = readable
    ? await deps.projects.findManyByIds([input.projectId])
    : []
  if (project?.companyId !== input.companyId) {
    throw new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE)
  }
}

/**
 * O plano da URL (com as tarefas e a execução atual de cada), para mexer nele: projeto fora do
 * alcance → 404; quem não pode aprovar no projeto → 403 `forbidden`; plano de outro projeto ou
 * inexistente → 404.
 */
export async function openPlanToRun(
  deps: Pick<PlanViewDeps, 'projects' | 'plans'>,
  input: PlanInput,
): Promise<PlanWithTasks> {
  await openProjectPlans(deps, input)
  if (!canRunPlans(input.ability, input.projectId)) {
    throw new AuthError('forbidden', RUN_PLANS_FORBIDDEN_MESSAGE)
  }
  const plan = (await deps.plans.listByProject(input.projectId)).find(
    (p) => p.id === input.planId,
  )
  if (!plan) throw new AuthError('not_found', PLAN_NOT_FOUND_MESSAGE)
  return plan
}

/** A tarefa (ou subtarefa) da URL dentro do plano; senão 404. */
export function taskOf(plan: PlanWithTasks, taskId: string): TaskWithRun {
  const task = plan.tasks.find((t) => t.id === taskId)
  if (!task) throw new AuthError('not_found', TASK_NOT_FOUND_MESSAGE)
  return task
}

/** O plano como o painel lê, relido agora (depois de iniciar, cancelar, retomar ou tentar). */
export async function loadPlanView(
  deps: PlanViewDeps,
  input: PlanInput,
): Promise<PlanView> {
  const plans = await deps.plans.listByProject(input.projectId)
  const [view] = await presentPlans(deps, input.companyId, input.projectId, [
    plans.find((p) => p.id === input.planId)!,
  ])
  return view!
}

/**
 * Depois de gravar, o passo do plano na hora. Falhar aqui não desfaz o que a pessoa fez: o erro
 * vai para o log e o varredor tenta de novo em 5 s.
 */
export async function advanceQuietly(
  deps: {
    readonly advancePlans: { advance(planId: string): Promise<void> }
    readonly log: ErrorLogPort
  },
  planId: string,
): Promise<void> {
  try {
    await deps.advancePlans.advance(planId)
  } catch (error) {
    deps.log.error(`plano ${planId}: o passo depois da ação falhou`, error)
  }
}

/** Os planos como o painel lê, na ordem recebida. */
export async function presentPlans(
  deps: PlanViewDeps,
  companyId: string,
  projectId: string,
  plans: readonly PlanWithTasks[],
): Promise<PlanView[]> {
  // a atividade das execuções rodando, numa consulta só
  const running = plans.flatMap((p) =>
    p.tasks.flatMap((t) =>
      t.currentRun?.status === 'running' ? [t.currentRun.id] : [],
    ),
  )
  const [tree, capri, roleOf, threads, costs, activity] = await Promise.all([
    deps.teams.listTree(companyId),
    deps.teams.findCapri(companyId),
    loadRoleLookup(deps.agentRoles, companyId),
    deps.feed.listThreads(projectId),
    deps.plans.costByPlan(plans.map((p) => p.id)),
    deps.runEvents.latestActivity(running),
  ])
  const squads = tree.flatMap((team) => team.squads)
  const agents = new Map<string, AgentCard>(
    [...squads.flatMap((s) => s.agents), ...(capri ? [capri] : [])].map(
      (agent) => [agent.id, toAgentCard(agent, roleOf)],
    ),
  )
  const world: World = {
    agents,
    squadNames: new Map(squads.map((s) => [s.id, s.name])),
    threadOf: new Map(
      threads.flatMap((t) => (t.taskId ? [[t.taskId, t.id] as const] : [])),
    ),
    approvals: deps.approvals,
    activity,
  }
  const views: PlanView[] = []
  for (const plan of plans) {
    const tops = plan.tasks.filter((t) => t.parentId === null)
    const tasks: TaskView[] = []
    for (const top of tops) {
      const children = plan.tasks.filter(
        (t) => t.parentId === top.id && t.round === top.reworks,
      )
      const subtasks: TaskView[] = []
      for (const child of children) {
        subtasks.push(await taskView(world, child, top.id, []))
      }
      tasks.push(await taskView(world, top, top.id, subtasks))
    }
    const states = tasks
      .flatMap((t) => [t, ...t.subtasks])
      .map((t) => t.activity?.state)
    views.push({
      id: plan.id,
      chatId: plan.chatId,
      proposedByRunId: plan.proposedByRunId,
      title: plan.title,
      summary: plan.summary,
      slug: plan.slug,
      branch: PLAN_BRANCH_PREFIX + plan.slug,
      worktreePath: planWorktreePath(plan.projectId, plan.slug),
      status: plan.status,
      estimateUsd: plan.estimateUsd,
      estimateMinutes: plan.estimateMinutes,
      costUsd: costs.get(plan.id)!,
      working: states.filter((state) => state === 'working').length,
      queued: states.filter((state) => state === 'queued').length,
      createdAt: plan.createdAt.toISOString(),
      startedAt: plan.startedAt?.toISOString() ?? null,
      finishedAt: plan.finishedAt?.toISOString() ?? null,
      fichaPath: `${FICHA_DIR}/${plan.slug}.md`,
      tasks,
    })
  }
  return views
}

type World = {
  agents: ReadonlyMap<string, AgentCard>
  squadNames: ReadonlyMap<string, string>
  threadOf: ReadonlyMap<string, string>
  approvals: PlanViewDeps['approvals']
  activity: ReadonlyMap<string, RunActivity>
}

async function taskView(
  world: World,
  task: TaskWithRun,
  topId: string,
  subtasks: TaskView[],
): Promise<TaskView> {
  const squadName =
    task.squadId === null ? undefined : world.squadNames.get(task.squadId)
  return {
    id: task.id,
    n: task.n,
    kind: task.kind,
    title: task.title,
    acceptance: task.acceptance,
    status: task.status,
    squad:
      squadName === undefined ? null : { id: task.squadId!, name: squadName },
    dependsOn: task.dependsOn,
    leader: mini(world, task.leaderId),
    assignee: mini(world, task.assigneeId),
    verifier: mini(world, task.verifierId),
    attempts: task.attempts,
    reworks: task.reworks,
    failureReason: task.failureReason,
    queued: task.currentRun?.status === 'queued',
    activity: activityOf(world, task),
    pausedApproval: await pausedApprovalOf(world, task),
    threadId: world.threadOf.get(topId) ?? null,
    subtasks,
  }
}

function activityOf(world: World, task: TaskWithRun): TaskActivity | null {
  const run = task.currentRun
  if (run?.status !== 'queued' && run?.status !== 'running') return null
  // quem faz saiu da empresa: o nome genérico
  const agentName = world.agents.get(run.agentId)?.name ?? ROLE_FALLBACK_TITLE
  if (run.status === 'queued') {
    return {
      agentId: run.agentId,
      agentName,
      state: 'queued',
      summary: null,
      at: run.createdAt.toISOString(),
    }
  }
  // rodando sem evento gravado ainda: desde que a execução foi criada
  const now = world.activity.get(run.id)
  return {
    agentId: run.agentId,
    agentName,
    state: 'working',
    summary: now?.summary ?? null,
    at: (now?.at ?? run.createdAt).toISOString(),
  }
}

function mini(world: World, agentId: string | null): AgentMini | null {
  const card = agentId === null ? undefined : world.agents.get(agentId)
  if (!card) return null
  const { id, name, rank, iconFace, iconScheme } = card
  return { id, name, rank, iconFace, iconScheme }
}

async function pausedApprovalOf(
  world: World,
  task: TaskWithRun,
): Promise<TaskView['pausedApproval']> {
  if (task.status !== 'paused_no_approval' || task.pausedApprovalId === null) {
    return null
  }
  const record = await world.approvals.findById(task.pausedApprovalId)
  if (!record) return null
  // quem pediu saiu do squad (ou da empresa): o nome genérico
  const agent = world.agents.get(record.requestedByAgentId)
  return {
    id: record.id,
    summary: permissionPostText(
      agent?.name ?? ROLE_FALLBACK_TITLE,
      record.payload as PermissionApprovalPayload,
    ),
    expiredAt: record.expiresAt.toISOString(),
  }
}
