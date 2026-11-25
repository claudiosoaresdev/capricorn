'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'
import type { LoginResult } from '@/lib/api/types'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

export type VerifyLoginCodeInput = { email: string; code: string }

/**
 * Entrar com o código do e-mail (`POST /api/session/login-code`). Como o
 * login com senha: `{ ok }` (cookies gravados) ou `{ mfaRequired }` (segue
 * para as duas etapas).
 */
export function useVerifyLoginCode() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // o código vai nas variáveis: não guardar a mutação depois de usada
    gcTime: 0,
    mutationFn: async (input: VerifyLoginCodeInput) =>
      (
        await sessionApi.post<LoginResult>('/login-code', {
          ...input,
          deviceName: deviceName(),
        })
      ).data,
    onSuccess: async (result) => {
      if ('ok' in result) {
        await queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      }
    },
  })
}
