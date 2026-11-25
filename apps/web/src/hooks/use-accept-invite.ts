'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'
import type { AcceptInviteInput } from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

/** Com sessão: só o token. Sem conta: o token + nome e senha da conta nova. */
export type AcceptInviteVariables =
  { token: string } | ({ token: string } & AcceptInviteInput)

/**
 * Aceitar convite (`POST /api/session/invite/accept`). Com sessão, a rota usa
 * o Bearer do cookie; sem conta, cria a conta e grava a sessão nos cookies.
 */
export function useAcceptInvite() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha (conta nova) vai nas variáveis: não guardar a mutação
    gcTime: 0,
    mutationFn: async (variables: AcceptInviteVariables) =>
      (
        await sessionApi.post<{ membershipId: string }>(
          '/invite/accept',
          'name' in variables
            ? { ...variables, deviceName: deviceName() }
            : variables,
        )
      ).data,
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
