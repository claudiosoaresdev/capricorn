'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { SignUpInput } from '@/lib/validation/auth'

/**
 * Cadastro: `POST /auth/signup`. A API responde 202 igual para e-mail novo ou
 * já cadastrado (o dono da conta existente recebe outro e-mail).
 */
export function useSignUp() {
  return useMutation({
    mutationFn: async (input: SignUpInput) => {
      await api.post('/auth/signup', input)
    },
  })
}
