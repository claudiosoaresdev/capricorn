'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { createCompany } from '@/services/companies.service'

import { sessionQueryKey } from './use-session'

/** Criar empresa (`POST /companies`): quem cria vira Dono e a Capri vem junto. */
export function useCreateCompany() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => createCompany(name),
    // a empresa nova entra no /me
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
  })
}
