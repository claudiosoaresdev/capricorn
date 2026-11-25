'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { CompanyRole, Member, PendingInvite } from '@/lib/api/types'

import { sessionQueryKey } from './use-session'

export const membersQueryKey = (companyId: string) =>
  ['companies', companyId, 'members'] as const
export const invitesQueryKey = (companyId: string) =>
  ['companies', companyId, 'invites'] as const

const companyPath = (companyId: string, ...rest: string[]) =>
  ['/companies', companyId, ...rest]
    .map((part, index) => (index === 0 ? part : encodeURIComponent(part)))
    .join('/')

/** Pessoas da empresa (`GET /companies/:companyId/memberships`). */
export function useMembers(companyId: string) {
  return useQuery({
    queryKey: membersQueryKey(companyId),
    queryFn: async () =>
      (
        await api.get<{ members: Member[] }>(
          companyPath(companyId, 'memberships'),
        )
      ).data.members,
  })
}

/**
 * Convites pendentes (`GET /companies/:companyId/invites`). Só Dono/Admin
 * podem ver: quem não pode passa `enabled: false` e nada é pedido.
 */
export function useInvites(
  companyId: string,
  { enabled }: { enabled: boolean },
) {
  return useQuery({
    queryKey: invitesQueryKey(companyId),
    queryFn: async () =>
      (
        await api.get<{ invites: PendingInvite[] }>(
          companyPath(companyId, 'invites'),
        )
      ).data.invites,
    enabled,
  })
}

/** Trocar o papel (`PATCH …/memberships/:id`); 403 e 409 `last_owner` vêm da API. */
export function useChangeMemberRole(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      membershipId,
      role,
    }: {
      membershipId: string
      role: CompanyRole
    }) => {
      await api.patch(companyPath(companyId, 'memberships', membershipId), {
        role,
      })
    },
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
    mutationFn: async (membershipId: string) => {
      await api.delete(companyPath(companyId, 'memberships', membershipId))
    },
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
    mutationFn: async ({ email, role, projectIds = [] }: CreateInviteInput) =>
      (
        await api.post<{ inviteId: string }>(
          companyPath(companyId, 'invites'),
          {
            email,
            role,
            projectIds,
          },
        )
      ).data,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invitesQueryKey(companyId) }),
  })
}

/** Revogar um convite pendente (`DELETE …/invites/:id`). */
export function useRevokeInvite(companyId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (inviteId: string) => {
      await api.delete(companyPath(companyId, 'invites', inviteId))
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invitesQueryKey(companyId) }),
  })
}
