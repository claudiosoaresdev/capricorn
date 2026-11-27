'use client'

import { useQuery } from '@tanstack/react-query'

import { getAgent } from '@/services/agents.service'

export const agentQueryKey = (companyId: string, agentId: string) =>
  ['companies', companyId, 'agents', agentId] as const

/** A ficha do agente (`GET /companies/:companyId/agents/:agentId`). */
export function useAgent(companyId: string | undefined, agentId: string) {
  return useQuery({
    queryKey: agentQueryKey(companyId ?? '', agentId),
    queryFn: () => getAgent(companyId as string, agentId),
    enabled: Boolean(companyId),
  })
}
