'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'

/** Confirma o e-mail com o token do link: `POST /auth/verify-email` (204). */
export function useVerifyEmail() {
  return useMutation({
    // o token do link não fica no cache de mutações depois de usado
    gcTime: 0,
    mutationFn: async (token: string) => {
      // token só no corpo (spec §7.9), nunca na URL da API
      await api.post('/auth/verify-email', { token })
    },
  })
}
