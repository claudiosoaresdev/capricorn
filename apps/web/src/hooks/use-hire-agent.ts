'use client'

import { useMutation } from '@tanstack/react-query'

import type { HireInput } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { hireAgent } from '@/services/agents.service'

import { teamsQueryKey } from './use-teams'

/** Contratar (`POST …/agents`); a árvore da empresa recarrega. */
export function useHireAgent(companyId: string) {
  return useMutation({
    mutationFn: (input: HireInput) => hireAgent(companyId, input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: teamsQueryKey(companyId) }),
  })
}
