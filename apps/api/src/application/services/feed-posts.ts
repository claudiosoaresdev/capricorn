import type { FlowAction, PermissionRequest } from '@capricorn/agents'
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
  failedReworks: (title: string, reworks: number) =>
    `${title} falhou depois de ${reworks} reprovas`,
  verifiedBy: (agent: string) => `verificou ${agent}`,
  planCancelled: (person: string) => `Plano cancelado por ${person}`,
} as const

/** Verbo do pedido sem comando (arquivo ou tool), como na Sua vez: "ler", "editar"… */
const PERMISSION_VERBS: Record<FlowAction, string> = {
  READ: 'ler',
  EDIT: 'editar',
  RUN_COMMAND: 'rodar',
  PUSH: 'fazer push com',
  MERGE: 'fazer merge com',
}

/**
 * Texto do post `approval` que um pedido de permissão de tarefa deixa na thread (Paper p-Y-0):
 * "{agente} pediu para rodar {comando}"; sem comando, o verbo da ação e o arquivo (ou a tool):
 * "{agente} pediu para editar {caminho}". A web põe "● Sua vez · " antes e "Abrir em Sua vez →"
 * depois.
 */
export function permissionPostText(
  agent: string,
  request: PermissionRequest,
): string {
  // comando (ou caminho) vazio conta como ausente: o texto nunca termina em "rodar "
  const command = request.command?.trim()
  if (command) return `${agent} pediu para rodar ${command}`
  const target = request.path?.trim() ? request.path : request.toolName
  return `${agent} pediu para ${PERMISSION_VERBS[request.action]} ${target}`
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
