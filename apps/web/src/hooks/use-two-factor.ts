'use client'

import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'

import { errorCodeOf } from '@/lib/api/errors'
import type {
  DisableTwoFactorInput,
  SetupTwoFactorInput,
} from '@/lib/validation/account'
import {
  disableTwoFactor,
  enableTwoFactor,
  regenerateRecoveryCodes,
  setupTwoFactor,
} from '@/services/two-factor.service'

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
    mutationFn: (input: SetupTwoFactorInput) => setupTwoFactor(input),
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Passo 2 (`POST /auth/2fa/enable`): código do app → 10 códigos (uma vez). */
export function useEnableTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { code: string }) => enableTwoFactor(input),
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Novos códigos de recuperação (invalida os antigos). */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { code: string }) => regenerateRecoveryCodes(input),
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    gcTime: 0,
  })
}

/** Desligar (`POST /auth/2fa/disable`): senha atual + código do app. */
export function useDisableTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: DisableTwoFactorInput) => disableTwoFactor(input),
    onSuccess: () => refreshSession(queryClient),
    onError: refreshOnForbidden(queryClient),
    // a senha não fica no cache de mutações
    gcTime: 0,
  })
}
