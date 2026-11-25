'use client'

import { useMutation } from '@tanstack/react-query'

import type { ForgotPasswordInput } from '@/lib/validation/auth'
import { forgotPassword } from '@/services/auth.service'

/**
 * Pede o link de nova senha: `POST /auth/password/forgot`. Sempre 202, com a
 * mesma resposta exista ou não a conta.
 */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: ForgotPasswordInput) => forgotPassword(input),
  })
}
