'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { CreatedCompany } from '@/lib/api/types'

import { sessionQueryKey } from './use-session'

/** Criar empresa (`POST /companies`): quem cria vira Dono e a Capri vem junto. */
export function useCreateCompany() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) =>
      (await api.post<CreatedCompany>('/companies', { name })).data,
    // a empresa nova entra no /me
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
  })
}
