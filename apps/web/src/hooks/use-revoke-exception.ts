'use client'

import { useMutation } from '@tanstack/react-query'

import type { ProjectPermissionsView } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { revokeException } from '@/services/project-permissions.service'

import { projectPermissionsQueryKey } from './use-project-permissions'

/**
 * Revogar uma exceção "Sempre para": ela sai da lista na hora e a tela
 * recarrega (a revogada aparece entre as que caíram). Num 409
 * `exception_already_revoked` a lista recarrega igual.
 */
export function useRevokeException(companyId: string, projectId: string) {
  const queryKey = projectPermissionsQueryKey(companyId, projectId)
  return useMutation({
    mutationFn: (exceptionId: string) =>
      revokeException(companyId, projectId, exceptionId),
    onSuccess: (_, exceptionId) =>
      queryClient.setQueryData<ProjectPermissionsView>(queryKey, (view) =>
        view
          ? {
              ...view,
              exceptions: view.exceptions.filter(
                (item) => item.id !== exceptionId,
              ),
            }
          : view,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
