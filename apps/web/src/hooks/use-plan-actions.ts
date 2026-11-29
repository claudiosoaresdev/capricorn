'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { PlanView } from '@/lib/api/types'
import {
  cancelPlan,
  type PlanTaskRef,
  resumeTask,
  retryTask,
  startPlan,
} from '@/services/plans.service'

import { plansQueryKey } from './use-plans'

/**
 * Mutação do plano: a resposta (o plano lido de novo) troca o da lista na
 * hora e a lista é pedida de novo. Os erros ficam com quem chama (toast).
 */
function usePlanMutation<T>(
  companyId: string,
  projectId: string,
  action: (input: T) => Promise<PlanView>,
) {
  const queryClient = useQueryClient()
  const queryKey = plansQueryKey(companyId, projectId)
  return useMutation({
    mutationFn: action,
    onSuccess: (plan) => {
      queryClient.setQueryData<PlanView[]>(queryKey, (list) =>
        list?.map((item) => (item.id === plan.id ? plan : item)),
      )
      void queryClient.invalidateQueries({ queryKey })
    },
  })
}

/** "Iniciar plano". */
export const useStartPlan = (companyId: string, projectId: string) =>
  usePlanMutation(companyId, projectId, (planId: string) =>
    startPlan(companyId, projectId, planId),
  )

/** "Cancelar plano". */
export const useCancelPlan = (companyId: string, projectId: string) =>
  usePlanMutation(companyId, projectId, (planId: string) =>
    cancelPlan(companyId, projectId, planId),
  )

/** "Retomar e pedir de novo" (passo pausado sem aprovação). */
export const useResumeTask = (companyId: string, projectId: string) =>
  usePlanMutation(companyId, projectId, (ref: PlanTaskRef) =>
    resumeTask(companyId, projectId, ref),
  )

/** "Tentar de novo" (passo que falhou). */
export const useRetryTask = (companyId: string, projectId: string) =>
  usePlanMutation(companyId, projectId, (ref: PlanTaskRef) =>
    retryTask(companyId, projectId, ref),
  )
