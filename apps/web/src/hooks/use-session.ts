'use client'

import { useQuery } from '@tanstack/react-query'

import type { Me } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'

export const sessionQueryKey = ['session'] as const

/**
 * Quem está logado (`GET /me`). Sem access em memória, tenta o refresh
 * (cookie httpOnly da API) antes; sem sessão → `null`.
 */
export function useSession() {
  return useQuery<Me | null>({
    queryKey: sessionQueryKey,
    queryFn: getCurrentUser,
    staleTime: 60_000,
  })
}
