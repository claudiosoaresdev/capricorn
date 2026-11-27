'use client'

import { useQuery } from '@tanstack/react-query'

import { listRoles } from '@/services/agents.service'

export const rolesQueryKey = (companyId: string) =>
  ['companies', companyId, 'roles'] as const

/** Funções para contratar (`GET /companies/:companyId/roles`). */
export function useRoles(companyId: string) {
  return useQuery({
    queryKey: rolesQueryKey(companyId),
    queryFn: () => listRoles(companyId),
  })
}
