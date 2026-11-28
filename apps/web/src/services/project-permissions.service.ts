import { api } from '@/lib/api/client'
import type { ProjectPermissionsView } from '@/lib/api/types'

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
