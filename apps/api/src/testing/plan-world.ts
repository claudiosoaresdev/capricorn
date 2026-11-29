import type { PlanStatus, TaskRunRole } from '@capricorn/agents'
import type {
  PlanRecord,
  RunStatusName,
  TaskRecord,
  TaskUpdate,
} from '@capricorn/database'

import { draftTasks } from '../application/services/plan-draft.js'
import { seedAgentWorld } from './agent-world.js'
import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'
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
