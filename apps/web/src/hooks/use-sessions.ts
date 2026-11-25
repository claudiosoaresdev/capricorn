'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { DeviceSession } from '@/lib/api/types'

export const sessionsQueryKey = ['sessions'] as const

const sessionPath = (id: string) => `/auth/sessions/${encodeURIComponent(id)}`

/** Aparelhos com sessão ativa (`GET /auth/sessions`); o atual vem marcado. */
export function useSessions() {
  return useQuery({
    queryKey: sessionsQueryKey,
    queryFn: async () =>
      (await api.get<{ sessions: DeviceSession[] }>('/auth/sessions')).data
        .sessions,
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
    mutationFn: async ({
      id,
      deviceName,
    }: {
      id: string
      deviceName: string
    }) => {
      await api.patch(sessionPath(id), { deviceName })
    },
    onSuccess: invalidate,
  })
}

/** Desconectar um aparelho (`DELETE /auth/sessions/:id`). */
export function useRevokeSession() {
  const invalidate = useInvalidateSessions()
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(sessionPath(id))
    },
    onSuccess: invalidate,
  })
}

/** Desconectar todos os outros (`DELETE /auth/sessions?scope=others`). */
export function useRevokeOtherSessions() {
  const invalidate = useInvalidateSessions()
  return useMutation({
    mutationFn: async () =>
      (
        await api.delete<{ revoked: number }>('/auth/sessions', {
          params: { scope: 'others' },
        })
      ).data,
    onSuccess: invalidate,
  })
}
