import { api } from '@/lib/api/client'
import type {
  GrantExceptionInput,
  ProjectPermissionsView,
  SetPermissionCellInput,
} from '@/lib/api/types'

/** Permissões do projeto: `/companies/:companyId/projects/:projectId/permissions/*`. */

const permissionsPath = (companyId: string, projectId: string, rest = '') =>
  `/companies/${encodeURIComponent(companyId)}/projects/${encodeURIComponent(projectId)}/permissions${rest}`

/** A matriz por rank (padrão + o que o projeto tirou), as exceções ativas e as que caíram. */
export async function getProjectPermissions(
  companyId: string,
  projectId: string,
): Promise<ProjectPermissionsView> {
  return (
    await api.get<ProjectPermissionsView>(permissionsPath(companyId, projectId))
  ).data
}

/**
 * Revoga uma exceção "Sempre para" (Dono/Admin). Erros da API: 403
 * `forbidden`, 404 `not_found`, 409 `exception_already_revoked`.
 */
export async function revokeException(
  companyId: string,
  projectId: string,
  exceptionId: string,
): Promise<void> {
  await api.post(
    permissionsPath(
      companyId,
      projectId,
      `/exceptions/${encodeURIComponent(exceptionId)}/revoke`,
    ),
  )
}

/**
 * Grava uma célula da matriz (Lê, Edita, Comandos ou Push de um rank) e
 * devolve a tela recalculada, igual ao GET. Erros da API: 403 `forbidden`,
 * 404 `not_found`, 422 `invalid_request`.
 */
export async function setPermissionCell(
  companyId: string,
  projectId: string,
  input: SetPermissionCellInput,
): Promise<ProjectPermissionsView> {
  return (
    await api.put<ProjectPermissionsView>(
      permissionsPath(companyId, projectId, '/matrix'),
      input,
    )
  ).data
}

/**
 * "Dar exceção" (Dono/Admin): o agente faz a ação sem pedir neste projeto.
 * Erros da API: 403 `forbidden`, 404 `not_found`, 409 `exception_exists`,
 * 422 `invalid_request`.
 */
export async function grantException(
  companyId: string,
  projectId: string,
  input: GrantExceptionInput,
): Promise<{ id: string }> {
  return (
    await api.post<{ id: string }>(
      permissionsPath(companyId, projectId, '/exceptions'),
      input,
    )
  ).data
}
