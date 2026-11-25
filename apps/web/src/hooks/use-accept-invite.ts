'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { AcceptInviteInput } from '@/lib/validation/auth'
import {
  acceptInvite,
  acceptInviteWithNewAccount,
} from '@/services/invites.service'
import { useAuthStore } from '@/stores/auth-store'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

/** Com sessão: só o token. Sem conta: o token + nome e senha da conta nova. */
export type AcceptInviteVariables =
  { token: string } | ({ token: string } & AcceptInviteInput)

/**
 * Aceitar convite (`POST /invites/accept`). Com sessão, a conta atual entra
 * na empresa; sem conta, a API cria a conta e devolve a sessão (access em
 * memória, refresh no cookie httpOnly).
 */
export function useAcceptInvite() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha (conta nova) vai nas variáveis: não guardar a mutação
    gcTime: 0,
    mutationFn: async (variables: AcceptInviteVariables) => {
      if (!('name' in variables)) {
        await acceptInvite(variables.token)
        return
      }
      const { tokens } = await acceptInviteWithNewAccount({
        ...variables,
        deviceName: deviceName(),
      })
      useAuthStore
        .getState()
        .setAccessToken(tokens.accessToken, tokens.expiresIn)
    },
    // marca a sessão como velha sem buscar agora: a tela do convite troca de
    // modo com uma sessão nova (e desmontaria antes de navegar); o início
    // busca de novo ao abrir
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: sessionQueryKey,
        refetchType: 'none',
      }),
  })
}
