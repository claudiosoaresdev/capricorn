'use client'

import { useQuery } from '@tanstack/react-query'

import { listTeams } from '@/services/agents.service'

export const teamsQueryKey = (companyId: string) =>
  ['companies', companyId, 'teams'] as const

/** Equipe → squad → agente (`GET /companies/:companyId/teams`). */
export function useTeams(companyId: string | undefined) {
  return useQuery({
    queryKey: teamsQueryKey(companyId ?? ''),
    queryFn: () => listTeams(companyId as string),
    enabled: Boolean(companyId),
  })
}
