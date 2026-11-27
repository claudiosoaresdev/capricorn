'use client'

import { useMutation } from '@tanstack/react-query'

import type { NewRoleInput } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { createRole } from '@/services/agents.service'

import { rolesQueryKey } from './use-roles'

/** Criar função da empresa (`POST …/roles`) e recarregar a lista. */
export function useCreateRole(companyId: string) {
  return useMutation({
    mutationFn: (input: NewRoleInput) => createRole(companyId, input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: rolesQueryKey(companyId) }),
  })
}
