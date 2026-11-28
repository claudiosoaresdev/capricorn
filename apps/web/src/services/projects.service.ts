import type { ProjectPermissions } from '@capricorn/agents'

import { api } from '@/lib/api/client'
import type { CreatedProject, ProjectItem } from '@/lib/api/types'

const base = (companyId: string) =>
  `/companies/${encodeURIComponent(companyId)}/projects`

/**
 * Projetos da empresa com a situação de cada um. Dono e Admin recebem todos;
 * Membro, só os dele.
 */
export async function listProjects(companyId: string): Promise<ProjectItem[]> {
  const { data } = await api.get<{ projects: ProjectItem[] }>(base(companyId))
  return data.projects
}

/**
 * Abre uma pasta como projeto (Dono/Admin): o runner ligado da pessoa liga a
 * pasta depois (`linkRequestId`). 409 `project_exists` (com `projectId`) se a
 * pasta já é projeto; 409 `runner_offline` sem runner ligado.
 */
export async function createProject(
  companyId: string,
  input: { name: string; path: string; permissions: ProjectPermissions },
): Promise<CreatedProject> {
  const { data } = await api.post<CreatedProject>(base(companyId), input)
  return data
}
