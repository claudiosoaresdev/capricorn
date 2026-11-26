'use client'

import { useMutation } from '@tanstack/react-query'

import { queryClient } from '@/lib/query-client'
import type { ChangePasswordInput } from '@/lib/validation/account'
import { changePassword } from '@/services/auth.service'

import { sessionsQueryKey } from './use-sessions'

/**
 * Trocar a senha (`POST /auth/password/change`): derruba os outros aparelhos
 * e devolve quantos saíram (`{ revoked }`).
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionsQueryKey }),
    // as senhas não ficam no cache de mutações
    gcTime: 0,
  })
}
