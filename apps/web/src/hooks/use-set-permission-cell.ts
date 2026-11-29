'use client'

import { useMutation } from '@tanstack/react-query'

import type {
  EditableMatrixAction,
  MatrixRank,
  ProjectPermissionsView,
  SetPermissionCellInput,
} from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { setPermissionCell } from '@/services/project-permissions.service'

import { projectPermissionsQueryKey } from './use-project-permissions'

/** Chave das gravações de célula: a tela lê as pendentes para mostrar o novo nível. */
export const setPermissionCellMutationKey = (
  companyId: string,
  projectId: string,
) => ['set-permission-cell', companyId, projectId] as const

/**
 * Gravar uma célula da matriz: a resposta (a tela recalculada) entra no
 * cache e a tela recarrega no fim, dando certo ou não. Cada célula tem seu
 * escopo: dois cliques rápidos gravam em ordem e o último vale no servidor.
 * `onError` vale para toda gravação (o `mutate` só avisa a última).
 */
export function useSetPermissionCell(
  companyId: string,
  projectId: string,
  cell: { rank: MatrixRank; action: EditableMatrixAction },
  onError: (error: unknown) => void,
) {
  const queryKey = projectPermissionsQueryKey(companyId, projectId)
  return useMutation({
    mutationKey: setPermissionCellMutationKey(companyId, projectId),
    scope: {
      id: [
        ...setPermissionCellMutationKey(companyId, projectId),
        cell.rank,
        cell.action,
      ].join(':'),
    },
    mutationFn: (input: SetPermissionCellInput) =>
      setPermissionCell(companyId, projectId, input),
    onSuccess: (view) =>
      queryClient.setQueryData<ProjectPermissionsView>(queryKey, view),
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
