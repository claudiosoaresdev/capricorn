'use client'

import { useMutation } from '@tanstack/react-query'

import type { UpdateAgentInput } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { updateAgent } from '@/services/agents.service'

import { agentQueryKey } from './use-agent'
import { agentEventsQueryKey } from './use-agent-events'
import { teamsQueryKey } from './use-teams'

/**
 * Editar a ficha (`PATCH …/agents/:agentId`): a resposta já é a ficha nova;
 * a árvore da empresa (nome) e os eventos recarregam.
 */
export function useUpdateAgent(companyId: string, agentId: string) {
  return useMutation({
    mutationFn: (input: UpdateAgentInput) =>
      updateAgent(companyId, agentId, input),
    onSuccess: (detail) => {
      queryClient.setQueryData(agentQueryKey(companyId, agentId), detail)
      void queryClient.invalidateQueries({ queryKey: teamsQueryKey(companyId) })
      void queryClient.invalidateQueries({
        queryKey: agentEventsQueryKey(companyId, agentId),
      })
    },
  })
}
