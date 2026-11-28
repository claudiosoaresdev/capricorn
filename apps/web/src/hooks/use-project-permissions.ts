'use client'

import { useQuery } from '@tanstack/react-query'

import { getProjectPermissions } from '@/services/project-permissions.service'

export const projectPermissionsQueryKey = (
  companyId: string,
  projectId: string,
) => ['companies', companyId, 'projects', projectId, 'permissions'] as const

/** `GET …/projects/:projectId/permissions`; sem projeto escolhido, espera. */
export function useProjectPermissions(
  companyId: string,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: projectPermissionsQueryKey(companyId, projectId ?? ''),
    queryFn: () => getProjectPermissions(companyId, projectId as string),
    enabled: Boolean(projectId),
  })
}
