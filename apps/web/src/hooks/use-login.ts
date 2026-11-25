'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { LoginInput } from '@/lib/validation/auth'
import { signIn } from '@/services/auth.service'

import { applySignIn, type SignInOutcome } from './apply-sign-in'
import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

export type { SignInOutcome } from './apply-sign-in'

/**
 * Entrar com e-mail e senha (`POST /auth/login`). Devolve `signed-in` (access
 * em memória, refresh no cookie httpOnly da API) ou `mfa-required` (segue
 * para as duas etapas com o desafio em memória).
 */
export function useLogin() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha vai nas variáveis: não guardar a mutação depois de usada
    gcTime: 0,
    mutationFn: async (input: LoginInput): Promise<SignInOutcome> =>
      applySignIn(await signIn({ ...input, deviceName: deviceName() })),
    onSuccess: async (outcome) => {
      if (outcome === 'signed-in') {
        await queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      }
    },
  })
}
