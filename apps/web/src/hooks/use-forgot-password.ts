'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { ForgotPasswordInput } from '@/lib/validation/auth'

/**
 * Pede o link de nova senha: `POST /auth/password/forgot`. Sempre 202, com a
 * mesma resposta exista ou não a conta.
 */
export function useForgotPassword() {
  return useMutation({
    mutationFn: async (input: ForgotPasswordInput) => {
      await api.post('/auth/password/forgot', input)
    },
  })
}
