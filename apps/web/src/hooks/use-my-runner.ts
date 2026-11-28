'use client'

import { useQuery } from '@tanstack/react-query'

import { getMyRunner } from '@/services/runner.service'

import { useCompanyPermissions } from './use-company-permissions'
import { useCurrentCompany } from './use-current-company'

/** O runner liga e desliga; quem vai abrir pasta precisa saber logo. */
export const MY_RUNNER_REFETCH_MS = 5_000

export const myRunnerQueryKey = (companyId: string) =>
  ['companies', companyId, 'runner'] as const

/**
 * `GET /companies/:companyId/runner`: o runner ligado da própria pessoa. Só
 * pergunta para quem abre pasta (Dono/Admin): para Membro a API dá 403.
 */
export function useMyRunner(companyId: string | undefined) {
  const { companies } = useCurrentCompany()
  const membership = companies.find((c) => c.companyId === companyId) ?? null
  const canOpenFolder = useCompanyPermissions(membership)?.openFolder ?? false
  return useQuery({
    queryKey: myRunnerQueryKey(companyId ?? ''),
    queryFn: () => getMyRunner(companyId as string),
    enabled: Boolean(companyId) && canOpenFolder,
    refetchInterval: MY_RUNNER_REFETCH_MS,
  })
}
