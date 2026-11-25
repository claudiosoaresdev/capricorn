'use client'

import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import { errorCodeOf } from '@/lib/api/errors'
import type { RecoveryCodes, TwoFactorSetup } from '@/lib/api/types'
import type {
  DisableTwoFactorInput,
  SetupTwoFactorInput,
} from '@/lib/validation/account'

export type TwoFactorStatus = 'unknown' | 'on' | 'off'

const statusQueryKey = ['two-factor-status'] as const

/**
 * Se as duas etapas estão ligadas. A API não expõe isso (o `/me` não traz o
 * campo): começa `unknown` e é deduzido das respostas — ligar/desligar com
 * sucesso, ou o 403 `forbidden` de "já ligada"/"não ligada". Fica no cache
 * da sessão (some ao sair).
 */
export function useTwoFactorStatus() {
  return useQuery<TwoFactorStatus>({
    queryKey: statusQueryKey,
    queryFn: () => 'unknown',
    initialData: 'unknown',
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })
}

function setStatus(queryClient: QueryClient, status: TwoFactorStatus) {
  queryClient.setQueryData(statusQueryKey, status)
}

/** Quando o 403 `forbidden` quer dizer o estado oposto ao pedido. */
function onForbidden(queryClient: QueryClient, status: TwoFactorStatus) {
  return (error: unknown) => {
    if (errorCodeOf(error) === 'forbidden') setStatus(queryClient, status)
  }
}

/** Passo 1 (`POST /auth/2fa/setup`): senha atual → URI do QR e chave. */
export function useSetupTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: SetupTwoFactorInput) =>
      (await api.post<TwoFactorSetup>('/auth/2fa/setup', input)).data,
    onError: onForbidden(queryClient, 'on'),
    gcTime: 0,
  })
}

/** Passo 2 (`POST /auth/2fa/enable`): código do app → 10 códigos (uma vez). */
export function useEnableTwoFactor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { code: string }) =>
      (await api.post<RecoveryCodes>('/auth/2fa/enable', input)).data,
    onSuccess: () => setStatus(queryClient, 'on'),
    gcTime: 0,
  })
}

/** Novos códigos de recuperação (invalida os antigos). */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { code: string }) =>
      (await api.post<RecoveryCodes>('/auth/2fa/recovery-codes', input)).data,
    onSuccess: () => setStatus(queryClient, 'on'),
    onError: onForbidden(queryClient, 'off'),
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
    onSuccess: () => setStatus(queryClient, 'off'),
    onError: onForbidden(queryClient, 'off'),
  })
}
