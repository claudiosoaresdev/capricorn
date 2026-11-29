import { api } from '@/lib/api/client'
import type { PlanView } from '@/lib/api/types'

/** Planos da Capri num projeto: `/companies/:companyId/projects/:projectId/plans`. */

const plansPath = (companyId: string, projectId: string, path = '') =>
  `/companies/${encodeURIComponent(companyId)}/projects/${encodeURIComponent(projectId)}/plans${path}`

/** Uma tarefa (ou subtarefa) de um plano. */
export type PlanTaskRef = { planId: string; taskId: string }

/** Os planos do projeto, do mais novo ao mais antigo (substituídos inclusos). */
export async function listPlans(
  companyId: string,
  projectId: string,
): Promise<PlanView[]> {
  return (await api.get<PlanView[]>(plansPath(companyId, projectId))).data
}

async function postPlan(
  companyId: string,
  projectId: string,
  path: string,
): Promise<PlanView> {
  return (await api.post<PlanView>(plansPath(companyId, projectId, path))).data
}

/** "Iniciar plano": 409 `plan_not_awaiting_start` / `project_without_runner`. */
export const startPlan = (
  companyId: string,
  projectId: string,
  planId: string,
) => postPlan(companyId, projectId, `/${encodeURIComponent(planId)}/start`)

/** "Cancelar plano": 409 `plan_finished`. */
export const cancelPlan = (
  companyId: string,
  projectId: string,
  planId: string,
) => postPlan(companyId, projectId, `/${encodeURIComponent(planId)}/cancel`)

const taskPath = ({ planId, taskId }: PlanTaskRef, action: string) =>
  `/${encodeURIComponent(planId)}/tasks/${encodeURIComponent(taskId)}/${action}`

/** "Retomar e pedir de novo": 409 `task_not_paused`, `agent_gone`… */
export const resumeTask = (
  companyId: string,
  projectId: string,
  ref: PlanTaskRef,
) => postPlan(companyId, projectId, taskPath(ref, 'resume'))

/** "Tentar de novo": 409 `task_not_failed`, `agent_gone`… */
export const retryTask = (
  companyId: string,
  projectId: string,
  ref: PlanTaskRef,
) => postPlan(companyId, projectId, taskPath(ref, 'retry'))
