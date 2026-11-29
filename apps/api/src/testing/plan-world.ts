import type { CloudCommand, PlanStatus, TaskRunRole } from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import type {
  PlanRecord,
  RunStatusName,
  TaskRecord,
  TaskUpdate,
} from '@capricorn/database'

import { draftTasks } from '../application/services/plan-draft.js'
import { AdvancePlans } from '../application/use-cases/advance-plans.use-case.js'
import { seedAgentWorld } from './agent-world.js'
import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'
import { companiesOf } from './spending-world.js'
import { seedTeamWorld } from './team-world.js'

export const PLAN_NOW = new Date('2026-11-29T12:00:00Z')

/**
 * O mundo dos planos: `seedAgentWorld` (projeto `p1` no `runner-1`, `p2` sem computador) e
 * `seedTeamWorld` (a Capri; `launches` liderado pela Iara com Kim e Bia; `content` só com a
 * Vera, sem líder; `core` só com o Rui, sem líder).
 */
export async function seedPlanWorld(
  repos: InMemoryAgentRepositories,
): Promise<void> {
  await seedAgentWorld(repos)
  seedTeamWorld(repos)
}

export interface PlanSeed {
  id?: string
  projectId?: string
  chatId?: string
  slug?: string
  title?: string
  status?: PlanStatus
  /** Tarefas de trabalho `1..k` (o Verificar e o Documentar entram depois delas). */
  tasks?: { title?: string; squadId: string; dependsOn?: number[] }[]
}

/** Um plano da Capri (`draftTasks`, como a proposta grava), já no status pedido (padrão `running`). */
export async function seedPlan(
  repos: InMemoryAgentRepositories,
  seed: PlanSeed = {},
): Promise<PlanRecord> {
  const slug = seed.slug ?? 'central-de-ajuda'
  const work = seed.tasks ?? [{ squadId: 'launches' }]
  const plan = await repos.plans.createDraft({
    id: seed.id,
    companyId: 'acme',
    projectId: seed.projectId ?? 'p1',
    chatId: seed.chatId ?? 'chat-capri',
    proposedByRunId: 'run-capri',
    slug,
    title: seed.title ?? 'Central de ajuda',
    summary: 'Uma central de ajuda no site.',
    estimateUsd: 5,
    estimateMinutes: 30,
    createdByUserId: 'u1',
    tasks: draftTasks(
      {
        title: seed.title ?? 'Central de ajuda',
        summary: 'Uma central de ajuda no site.',
        estimateUsd: 5,
        estimateMinutes: 30,
        tasks: work.map((t, i) => ({
          n: i + 1,
          title: t.title ?? `Tarefa ${i + 1}`,
          acceptance: `Aceite ${i + 1}`,
          squadId: t.squadId,
          dependsOn: t.dependsOn ?? [],
        })),
      },
      slug,
    ),
  })
  await repos.plans.transitionPlan(plan.id, ['awaiting_start'], {
    status: seed.status ?? 'running',
  })
  return (await repos.plans.findById(plan.id))!
}

/** A tarefa de cima `n` do plano. */
export function topTask(
  repos: InMemoryAgentRepositories,
  planId: string,
  n: number,
): TaskRecord {
  return [...repos.data.tasks.values()].find(
    (t) => t.planId === planId && t.parentId === null && t.n === n,
  )!
}

/** As subtarefas de uma tarefa, por `n`. */
export function subtasksOf(
  repos: InMemoryAgentRepositories,
  parentId: string,
): TaskRecord[] {
  return [...repos.data.tasks.values()]
    .filter((t) => t.parentId === parentId)
    .sort((a, b) => a.n - b.n)
}

export function setTask(
  repos: InMemoryAgentRepositories,
  taskId: string,
  patch: TaskUpdate,
): void {
  Object.assign(repos.data.tasks.get(taskId)!, patch)
}

/** Uma execução da tarefa (a atual dela), no status e com o resultado dados. */
export function seedTaskRun(
  repos: InMemoryAgentRepositories,
  task: TaskRecord,
  run: {
    id: string
    agentId: string
    role: TaskRunRole
    status: RunStatusName
    text?: string | null
    sessionId?: string | null
    error?: string | null
    squadId?: string | null
  },
): void {
  repos.data.runs.set(run.id, {
    id: run.id,
    companyId: 'acme',
    projectId: 'p1',
    agentId: run.agentId,
    chatId: null,
    taskId: task.id,
    threadId: null,
    taskRole: run.role,
    squadId: run.squadId ?? null,
    status: run.status,
    error: run.error ?? null,
    sessionId: run.sessionId ?? null,
    resultText: run.text ?? null,
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    createdAt: PLAN_NOW,
    finishedAt: null,
  })
  setTask(repos, task.id, { currentRunId: run.id })
}

/** O que o hub dos testes mandou (com o runner ligado) e a chave para desligar. */
export interface PlanHub {
  online: boolean
  readonly sent: { runnerId: string; command: CloudCommand }[]
  isOnline(runnerId: string): boolean
  send(runnerId: string, command: CloudCommand): boolean
}

export function planHub(): PlanHub {
  const hub: PlanHub = {
    online: true,
    sent: [],
    isOnline: () => hub.online,
    send(runnerId, command) {
      if (!hub.online) return false
      hub.sent.push({ runnerId, command })
      return true
    },
  }
  return hub
}

/**
 * As dependências das rotas dos planos (e do varredor) sobre os repositórios em memória: o
 * relógio parado em `PLAN_NOW`, ids `id-1, id-2…`, a Ana (`user-ana`) como pessoa e a Acme.
 */
export function planDeps(
  repos: InMemoryAgentRepositories,
  options: { audit: AuditLog; hub?: PlanHub },
) {
  let ids = 0
  const base = {
    ...repos,
    companies: companiesOf({ id: 'acme', name: 'Acme' }),
    users: {
      findById: async (id: string) =>
        id === 'user-ana' ? { name: 'Ana' } : null,
    },
    hub: options.hub ?? planHub(),
    audit: options.audit,
    clock: { now: () => PLAN_NOW },
    ids: { next: () => `id-${++ids}` },
  }
  return {
    ...base,
    advancePlans: new AdvancePlans(base),
    /** O que `advanceQuietly` engoliu (a mensagem e o erro). */
    log: {
      errors: [] as [string, unknown][],
      error(message: string, error: unknown) {
        this.errors.push([message, error])
      },
    },
  }
}

/**
 * A tarefa pausada "Sem aprovação": o pedido de permissão `approvalId` da execução `runId` (do
 * agente) expirou, a execução terminou cancelada e a máquina já pausou a tarefa com o papel
 * pendente (e a sessão guardada).
 */
export async function pauseOnExpiredApproval(
  repos: InMemoryAgentRepositories,
  task: TaskRecord,
  options: {
    approvalId: string
    runId: string
    agentId: string
    role: TaskRunRole
    sessionId?: string | null
    expiresAt?: Date
    projectId?: string
  },
): Promise<void> {
  const projectId = options.projectId ?? 'p1'
  const expiresAt =
    options.expiresAt ?? new Date(PLAN_NOW.getTime() - 3_600_000)
  await repos.runs.create({
    id: options.runId,
    companyId: 'acme',
    projectId,
    agentId: options.agentId,
    chatId: null,
    taskId: task.id,
    taskRole: options.role,
  })
  await repos.runs.update(options.runId, {
    status: 'cancelled',
    sessionId: options.sessionId ?? null,
  })
  await repos.approvals.create({
    id: options.approvalId,
    companyId: 'acme',
    projectId,
    type: 'permission',
    requestedByAgentId: options.agentId,
    runId: options.runId,
    payload: {
      requestKey: `key-${options.approvalId}`,
      action: 'PUSH',
      toolName: 'Bash',
      command: 'git push origin main',
      path: null,
      runId: options.runId,
    },
    optional: false,
    createdAt: new Date(expiresAt.getTime() - 86_400_000),
    expiresAt,
  })
  await repos.approvals.transition(options.approvalId, ['pending'], {
    status: 'expired',
  })
  setTask(repos, task.id, {
    status: 'paused_no_approval',
    pendingRole: options.role,
    pausedApprovalId: options.approvalId,
    currentRunId: null,
    sessionId: options.sessionId ?? null,
  })
}
