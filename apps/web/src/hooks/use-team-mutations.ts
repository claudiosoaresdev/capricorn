'use client'

import { useMutation } from '@tanstack/react-query'

import type { Sector } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import {
  createSquad,
  createTeam,
  moveAgent,
  type NewSquadInput,
  setSquadLeader,
  type SquadLeaderInput,
} from '@/services/teams.service'

import { agentQueryKey } from './use-agent'
import { spendingQueryKey } from './use-spending'
import { teamsQueryKey } from './use-teams'

const reloadTeams = (companyId: string) =>
  void queryClient.invalidateQueries({ queryKey: teamsQueryKey(companyId) })

/** "Nova equipe" (`POST …/teams`). */
export function useCreateTeam(companyId: string) {
  return useMutation({
    mutationFn: (sector: Sector) => createTeam(companyId, sector),
    onSuccess: () => reloadTeams(companyId),
  })
}

/** "Novo squad" (`POST …/squads`); os Limites ganham o squad. */
export function useCreateSquad(companyId: string) {
  return useMutation({
    mutationFn: (input: NewSquadInput) => createSquad(companyId, input),
    onSuccess: () => {
      reloadTeams(companyId)
      void queryClient.invalidateQueries({
        queryKey: spendingQueryKey(companyId),
      })
    },
  })
}

/** "Definir líder" (`PUT …/squads/:id/leader`). */
export function useSetSquadLeader(companyId: string, squadId: string) {
  return useMutation({
    mutationFn: (input: SquadLeaderInput) =>
      setSquadLeader(companyId, squadId, input),
    onSuccess: () => reloadTeams(companyId),
  })
}

/** "Mover {nome}" (`PATCH …/agents/:id` com `squadId`). */
export function useMoveAgent(companyId: string) {
  return useMutation({
    mutationFn: ({ agentId, squadId }: { agentId: string; squadId: string }) =>
      moveAgent(companyId, agentId, squadId),
    onSuccess: (_detail, { agentId }) => {
      reloadTeams(companyId)
      void queryClient.invalidateQueries({
        queryKey: agentQueryKey(companyId, agentId),
      })
    },
  })
}
