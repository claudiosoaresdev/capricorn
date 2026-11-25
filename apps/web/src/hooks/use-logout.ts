'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'

import { forgetSessionData } from './session-cache'

/**
 * Sair (`POST /api/session/logout`): a rota encerra a sessão na API e limpa
 * os cookies; aqui o cache da conta é esquecido mesmo se a chamada falhar.
 */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      await sessionApi.post('/logout')
    },
    onSettled: () => forgetSessionData(queryClient),
  })
}
