'use client'

import { useMutation } from '@tanstack/react-query'

import type { GrantExceptionInput } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { grantException } from '@/services/project-permissions.service'

import { projectPermissionsQueryKey } from './use-project-permissions'

/** "Dar exceção": grava e recarrega a tela (a nova entra na lista). */
export function useGrantException(companyId: string, projectId: string) {
  return useMutation({
    mutationFn: (input: GrantExceptionInput) =>
      grantException(companyId, projectId, input),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: projectPermissionsQueryKey(companyId, projectId),
      }),
  })
}
