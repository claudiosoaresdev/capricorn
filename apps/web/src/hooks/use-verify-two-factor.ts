'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { SignInError } from '@/lib/api/errors'
import type {
  RecoveryCodeInput,
  TwoFactorCodeInput,
} from '@/lib/validation/auth'
import { verifyTwoFactor } from '@/services/auth.service'
import { useUiStore } from '@/stores/ui-store'

import { applySignIn } from './apply-sign-in'
import { useDeviceName } from './use-device-name'
import { sessionQueryKey } from './use-session'

export type TwoFactorInput = TwoFactorCodeInput | RecoveryCodeInput

/**
 * Segunda etapa do login (`POST /auth/2fa/verify`): código do app ou de
 * recuperação, com o desafio que o login guardou em memória. Sem desafio
 * (página recarregada, 5 min passados) → `invalid_token`.
 */
export function useVerifyTwoFactor() {
  const queryClient = useQueryClient()
  const deviceName = useDeviceName()
  return useMutation({
    gcTime: 0,
    mutationFn: async (input: TwoFactorInput) => {
      const challengeToken = useUiStore.getState().twoFactorChallenge
      if (!challengeToken) throw new SignInError('invalid_token')
      try {
        applySignIn(
          await verifyTwoFactor({
            ...input,
            challengeToken,
            deviceName: deviceName(),
          }),
        )
      } catch (error) {
        // desafio vencido ou gasto não serve mais
        if (
          (error as { response?: { data?: { code?: string } } }).response?.data
            ?.code === 'invalid_token'
        ) {
          useUiStore.getState().setTwoFactorChallenge(null)
        }
        throw error
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
  })
}
