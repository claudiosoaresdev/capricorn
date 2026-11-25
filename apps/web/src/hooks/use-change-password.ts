'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { ChangePasswordInput } from '@/lib/validation/account'

import { sessionsQueryKey } from './use-sessions'

/**
 * Trocar a senha (`POST /auth/password/change`): derruba os outros aparelhos
 * e devolve quantos saíram (`{ revoked }`).
 */
export function useChangePassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: ChangePasswordInput) =>
      (await api.post<{ revoked: number }>('/auth/password/change', input))
        .data,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionsQueryKey }),
    // as senhas não ficam no cache de mutações
    gcTime: 0,
  })
}
