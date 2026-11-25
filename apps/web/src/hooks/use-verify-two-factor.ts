'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { signInWithCredentials } from '@/lib/auth/sign-in'
import type {
  RecoveryCodeInput,
  TwoFactorCodeInput,
} from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

export type TwoFactorInput = TwoFactorCodeInput | RecoveryCodeInput

/**
 * Segunda etapa do login (next-auth → `POST /auth/2fa/verify`): código do
 * app ou de recuperação. O desafio vem do cookie `cap_mfa` gravado no login.
 */
export function useVerifyTwoFactor() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    gcTime: 0,
    mutationFn: async (input: TwoFactorInput) => {
      await signInWithCredentials('two-factor', {
        ...input,
        deviceName: deviceName(),
      })
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
  })
}
