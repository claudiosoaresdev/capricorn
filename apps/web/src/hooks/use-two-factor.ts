'use client'

import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import { errorCodeOf } from '@/lib/api/errors'
import type { RecoveryCodes, TwoFactorSetup } from '@/lib/api/types'
import type {
  DisableTwoFactorInput,
  SetupTwoFactorInput,
} from '@/lib/validation/account'

import { sessionQueryKey } from './use-session'

/**
 * O estado das duas etapas vem do `/me` (`twoFactor`, via `useSession`):
 * cada mudança recarrega a sessão. Um 403 `forbidden` (já ligada / não
 * ligada) quer dizer que a tela estava desatualizada: recarrega também.
 */
function refreshSession(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: sessionQueryKey })
}

function refreshOnForbidden(queryClient: QueryClient) {
  return (error: unknown) => {
    if (errorCodeOf(error) === 'forbidden') void refreshSession(queryClient)
  }
}

/** Passo 1 (`POST /auth/2fa/setup`): senha atual → URI do QR e chave. */
export function useSetupTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: SetupTwoFactorInput) =>
      (await api.post<TwoFactorSetup>('/auth/2fa/setup', input)).data,
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Passo 2 (`POST /auth/2fa/enable`): código do app → 10 códigos (uma vez). */
export function useEnableTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { code: string }) =>
      (await api.post<RecoveryCodes>('/auth/2fa/enable', input)).data,
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Novos códigos de recuperação (invalida os antigos). */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { code: string }) =>
      (await api.post<RecoveryCodes>('/auth/2fa/recovery-codes', input)).data,
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Desligar (`POST /auth/2fa/disable`): senha atual + código do app. */
export function useDisableTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: DisableTwoFactorInput) => {
      await api.post('/auth/2fa/disable', input)
    },
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    // a senha não fica no cache de mutações
    gcTime: 0,
  })
}
