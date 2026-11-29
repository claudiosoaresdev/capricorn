import type { PermissionRequest } from '@capricorn/agents'
import type {
  FeedRepository,
  PlanRepository,
  TaskRecord,
  ThreadRecord,
} from '@capricorn/database'

/** Textos dos posts do sistema no feed (pt-BR exato do plano). */
export const systemPostText = {
  taskCreated: (acceptance: string) =>
    `Capri criou a tarefa no plano · aceite: ${acceptance}`,
  handoffToLeader: (leader: string, squad: string) =>
    `Capri passou a tarefa para ${leader}, líder do ${squad}`,
  handoffSubtask: (leader: string, title: string, assignee: string) =>
    `${leader} passou "${title}" para ${assignee}`,
  planStarted: (title: string, threads: number) =>
    `Plano ${title} começou · ${threads} threads abertas`,
  waitingLeader:
    'Ninguém neste squad pode liderar. A tarefa espera até ter líder.',
  waitingReviewer:
    'Sem revisor: ninguém Especialista ou acima ficou de fora das entregas. A tarefa espera.',
  pausedNoApproval: (agent: string) =>
    `Ninguém liberou o comando do ${agent} em 24 h`,
  failed: (title: string, attempts: number) =>
    `${title} falhou depois de ${attempts} tentativas`,
  verifiedBy: (agent: string) => `verificou ${agent}`,
  planCancelled: (person: string) => `Plano cancelado por ${person}`,
} as const

/**
 * Texto do post `approval` que um pedido de permissão de tarefa deixa na thread: a mesma linha
 * que o runner mostra no stream ("Esperando a Sua vez · …"), com o comando, o arquivo ou a tool.
 */
export function permissionPostText(request: PermissionRequest): string {
  return `Esperando a Sua vez · ${request.command ?? request.path ?? request.toolName}`
}

export interface ThreadOfTaskDeps {
  readonly plans: Pick<PlanRepository, 'findById'>
  readonly feed: Pick<FeedRepository, 'createTaskThread'>
}

/**
 * A thread da tarefa de cima (`parentId ?? id`): subtarefas falam na thread da mãe. Criada se
 * faltar (idempotente); `null` se o plano sumiu.
 */
export async function threadOfTask(
  deps: ThreadOfTaskDeps,
  task: Pick<TaskRecord, 'id' | 'planId' | 'parentId'>,
): Promise<ThreadRecord | null> {
  const plan = await deps.plans.findById(task.planId)
  if (!plan) return null
  return deps.feed.createTaskThread(
    plan.companyId,
    plan.projectId,
    task.parentId ?? task.id,
  )
}
