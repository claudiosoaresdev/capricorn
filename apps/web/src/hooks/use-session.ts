'use client'

import { useQuery } from '@tanstack/react-query'

import { fetchMe } from '@/lib/api/me'
import type { Me } from '@/lib/api/types'

export const sessionQueryKey = ['session'] as const

/**
 * Quem está logado (`GET /me` na API). `null` sem sessão do next-auth ou
 * depois de sair.
 */
export function useSession() {
  return useQuery<Me | null>({
    queryKey: sessionQueryKey,
    queryFn: fetchMe,
    staleTime: 60_000,
  })
}
