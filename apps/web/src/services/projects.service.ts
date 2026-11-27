import { api } from '@/lib/api/client'
import type { ProjectItem } from '@/lib/api/types'

/**
 * Projetos da empresa com a situação de cada um. Dono e Admin recebem todos;
 * Membro, só os dele.
 */
export async function listProjects(companyId: string): Promise<ProjectItem[]> {
  const { data } = await api.get<{ projects: ProjectItem[] }>(
    `/companies/${encodeURIComponent(companyId)}/projects`,
  )
  return data.projects
}
