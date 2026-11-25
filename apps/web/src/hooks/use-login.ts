'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'
import type { LoginResult } from '@/lib/api/types'
import type { LoginInput } from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

/**
 * Entrar com e-mail e senha (`POST /api/session/login`). Devolve `{ ok }` (os
 * cookies da sessão já foram gravados) ou `{ mfaRequired }` (segue para as
 * duas etapas; o desafio fica num cookie httpOnly).
 */
export function useLogin() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha vai nas variáveis: não guardar a mutação depois de usada
    gcTime: 0,
    mutationFn: async (input: LoginInput) =>
      (
        await sessionApi.post<LoginResult>('/login', {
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
