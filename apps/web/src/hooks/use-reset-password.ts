'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { ResetPasswordInput } from '@/lib/validation/auth'

type ResetPasswordVariables = ResetPasswordInput & { token: string }

/**
 * Nova senha com o token do link: `POST /auth/password/reset` (204). A API
 * encerra todas as sessões da conta.
 */
export function useResetPassword() {
  return useMutation({
    // token e senha nova não ficam no cache de mutações depois de usados
    gcTime: 0,
    mutationFn: async ({ token, newPassword }: ResetPasswordVariables) => {
      await api.post('/auth/password/reset', { token, newPassword })
    },
  })
}
