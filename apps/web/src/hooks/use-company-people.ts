'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { CompanyRole } from '@/lib/api/types'
import {
  changeMemberRole,
  createInvite,
  listInvites,
  listMembers,
  removeMember,
  revokeInvite,
} from '@/services/companies.service'

import { sessionQueryKey } from './use-session'

export const membersQueryKey = (companyId: string) =>
  ['companies', companyId, 'members'] as const
export const invitesQueryKey = (companyId: string) =>
  ['companies', companyId, 'invites'] as const

/** Pessoas da empresa (`GET /companies/:companyId/memberships`). */
export function useMembers(companyId: string) {
  return useQuery({
    queryKey: membersQueryKey(companyId),
    queryFn: () => listMembers(companyId),
  })
}

/**
 * Convites pendentes (`GET /companies/:companyId/invites`). Só Dono/Admin
 * podem ver: a tela só monta quem usa este hook quando o papel permite.
 */
export function useInvites(companyId: string) {
  return useQuery({
    queryKey: invitesQueryKey(companyId),
    queryFn: () => listInvites(companyId),
  })
}

/** Trocar o papel (`PATCH …/memberships/:id`); 403 e 409 `last_owner` vêm da API. */
export function useChangeMemberRole(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { membershipId: string; role: CompanyRole }) =>
      changeMemberRole(companyId, input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: membersQueryKey(companyId) }),
        // se foi o próprio papel, as permissões da tela mudam com o /me
        queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
      ]),
  })
}

/** Remover alguém da empresa (`DELETE …/memberships/:id`). */
export function useRemoveMember(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (membershipId: string) => removeMember(companyId, membershipId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: membersQueryKey(companyId) }),
  })
}

export type CreateInviteInput = {
  email: string
  role: 'admin' | 'member'
  projectIds?: string[]
}

/**
 * Convidar (`POST …/invites`). Também serve para "Reenviar": um convite novo
 * para o mesmo e-mail invalida o anterior na API.
 */
export function useCreateInvite(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ email, role, projectIds = [] }: CreateInviteInput) =>
      createInvite(companyId, { email, role, projectIds }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invitesQueryKey(companyId) }),
  })
}

/** Revogar um convite pendente (`DELETE …/invites/:id`). */
export function useRevokeInvite(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (inviteId: string) => revokeInvite(companyId, inviteId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invitesQueryKey(companyId) }),
  })
}
