'use client'

import { useQuery } from '@tanstack/react-query'

import { listAgentHistory } from '@/services/agents.service'

export const agentHistoryQueryKey = (companyId: string, agentId: string) =>
  ['companies', companyId, 'agents', agentId, 'history'] as const

/** Conversas do agente que a pessoa pode ver (`GET …/history`). */
export function useAgentHistory(
  companyId: string | undefined,
  agentId: string,
) {
  return useQuery({
    queryKey: agentHistoryQueryKey(companyId ?? '', agentId),
    queryFn: () => listAgentHistory(companyId as string, agentId),
    enabled: Boolean(companyId),
  })
}
