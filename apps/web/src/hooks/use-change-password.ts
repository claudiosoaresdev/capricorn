'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { ChangePasswordInput } from '@/lib/validation/account'
import { changePassword } from '@/services/auth.service'

import { sessionsQueryKey } from './use-sessions'

/**
 * Trocar a senha (`POST /auth/password/change`): derruba os outros aparelhos
 * e devolve quantos saíram (`{ revoked }`).
 */
export function useChangePassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionsQueryKey }),
    // as senhas não ficam no cache de mutações
    gcTime: 0,
  })
}
