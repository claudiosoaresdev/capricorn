'use client'

import { useQuery } from '@tanstack/react-query'

import { listAgentEvents } from '@/services/agents.service'

export const agentEventsQueryKey = (companyId: string, agentId: string) =>
  ['companies', companyId, 'agents', agentId, 'events'] as const

/** Eventos da ficha: contratado, renomeado, personalidade… (`GET …/events`). */
export function useAgentEvents(companyId: string | undefined, agentId: string) {
  return useQuery({
    queryKey: agentEventsQueryKey(companyId ?? '', agentId),
    queryFn: () => listAgentEvents(companyId as string, agentId),
    enabled: Boolean(companyId),
  })
}
