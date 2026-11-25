'use client'

import { useQuery } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'
import type { Me } from '@/lib/api/types'

export const sessionQueryKey = ['session'] as const

/**
 * Sessão atual (`GET /api/session` → `/me` da API). `null` depois de sair.
 * Os tokens nunca chegam aqui: ficam nos cookies httpOnly.
 */
export function useSession() {
  return useQuery<Me | null>({
    queryKey: sessionQueryKey,
    queryFn: async () => (await sessionApi.get<Me>('')).data,
    staleTime: 60_000,
  })
}
