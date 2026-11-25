'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  listSessions,
  renameSession,
  revokeOtherSessions,
  revokeSession,
} from '@/services/sessions.service'

export const sessionsQueryKey = ['sessions'] as const

/** Aparelhos com sessão ativa (`GET /auth/sessions`); o atual vem marcado. */
export function useSessions() {
  return useQuery({
    queryKey: sessionsQueryKey,
    queryFn: listSessions,
  })
}

function useInvalidateSessions() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: sessionsQueryKey })
}

/** Renomear um aparelho (`PATCH /auth/sessions/:id`, 1–40 caracteres). */
export function useRenameSession() {
  const invalidate = useInvalidateSessions()
  return useMutation({
    mutationFn: (input: { id: string; deviceName: string }) =>
      renameSession(input),
    onSuccess: invalidate,
  })
}

/** Desconectar um aparelho (`DELETE /auth/sessions/:id`). */
export function useRevokeSession() {
  const invalidate = useInvalidateSessions()
  return useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: invalidate,
  })
}

/** Desconectar todos os outros (`DELETE /auth/sessions?scope=others`). */
export function useRevokeOtherSessions() {
  const invalidate = useInvalidateSessions()
  return useMutation({
    mutationFn: () => revokeOtherSessions(),
    onSuccess: invalidate,
  })
}
