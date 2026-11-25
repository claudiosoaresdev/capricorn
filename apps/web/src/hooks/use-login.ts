'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type SignInOutcome, signInWithCredentials } from '@/lib/auth/sign-in'
import type { LoginInput } from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

/**
 * Entrar com e-mail e senha (next-auth → `POST /auth/login` na API). Devolve
 * `signed-in` (sessão gravada no cookie do next-auth) ou `mfa-required`
 * (segue para as duas etapas; o desafio fica num cookie httpOnly).
 */
export function useLogin() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // a senha vai nas variáveis: não guardar a mutação depois de usada
    gcTime: 0,
    mutationFn: (input: LoginInput): Promise<SignInOutcome> =>
      signInWithCredentials('password', {
        ...input,
        deviceName: deviceName(),
      }),
    onSuccess: async (outcome) => {
      if (outcome === 'signed-in') {
        await queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      }
    },
  })
}
