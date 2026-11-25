'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type SignInOutcome, signInWithCredentials } from '@/lib/auth/sign-in'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

export type VerifyLoginCodeInput = { email: string; code: string }

/**
 * Entrar com o código do e-mail (next-auth → `POST /auth/login/code/verify`).
 * Como o login com senha: `signed-in` ou `mfa-required`.
 */
export function useVerifyLoginCode() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    // o código vai nas variáveis: não guardar a mutação depois de usada
    gcTime: 0,
    mutationFn: (input: VerifyLoginCodeInput): Promise<SignInOutcome> =>
      signInWithCredentials('code', { ...input, deviceName: deviceName() }),
    onSuccess: async (outcome) => {
      if (outcome === 'signed-in') {
        await queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      }
    },
  })
}
