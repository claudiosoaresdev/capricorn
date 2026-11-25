'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { SignUpInput } from '@/lib/validation/auth'

/**
 * Cadastro: `POST /auth/signup`. A API responde 202 igual para e-mail novo ou
 * já cadastrado (o dono da conta existente recebe outro e-mail).
 * Quem usa deve chamar `reset()` depois do sucesso para soltar a senha.
 */
export function useSignUp() {
  return useMutation({
    // a senha está nas variáveis: sai do cache assim que ninguém observa
    gcTime: 0,
    mutationFn: async (input: SignUpInput) => {
      await api.post('/auth/signup', input)
    },
  })
}
