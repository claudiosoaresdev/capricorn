'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import { signInWithCredentials } from '@/lib/auth/sign-in'
import type { AcceptInviteInput } from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

/** Com sessão: só o token. Sem conta: o token + nome e senha da conta nova. */
export type AcceptInviteVariables =
  { token: string } | ({ token: string } & AcceptInviteInput)

/**
 * Aceitar convite (`POST /invites/accept`). Com sessão, o axios chama a API
 * com o Bearer; sem conta, entra pelo next-auth, que cria a conta na API e
 * grava a sessão.
 */
export function useAcceptInvite() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha (conta nova) vai nas variáveis: não guardar a mutação
    gcTime: 0,
    mutationFn: async (variables: AcceptInviteVariables) => {
      if ('name' in variables) {
        await signInWithCredentials('invite', {
          ...variables,
          deviceName: deviceName(),
        })
        return
      }
      await api.post('/invites/accept', { token: variables.token })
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
