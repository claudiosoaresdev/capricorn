'use client'

import { useCallback, useEffect } from 'react'
import { useParams } from 'next/navigation'

import type { ProjectItem } from '@/lib/api/types'
import { useProjectStore } from '@/stores/project-store'

import { useCurrentCompany } from './use-current-company'
import { useProjects } from './use-projects'

/**
 * Projeto em uso na empresa atual: o da URL (`/projects/[projectId]/…`), senão
 * o último escolhido no seletor (se ainda está na lista), senão o primeiro da
 * lista. Abrir pela URL um projeto da lista também o guarda como o último.
 */
export function useCurrentProject(): {
  project: ProjectItem | null
  isPending: boolean
  select: (projectId: string) => void
} {
  const { company, isLoading } = useCurrentCompany()
  const companyId = company?.companyId
  const params = useParams<{ projectId?: string }>()
  const projects = useProjects(companyId)
  const stored = useProjectStore((state) =>
    companyId ? state.lastProjectIdByCompany[companyId] : undefined,
  )
  const setLastProjectId = useProjectStore((state) => state.setLastProjectId)

  const list = projects.data ?? []
  const byId = (id: string | undefined) =>
    id ? list.find((project) => project.id === id) : undefined
  const urlProject = byId(params?.projectId)
  const project = urlProject ?? byId(stored) ?? list[0] ?? null
  // só guarda o da URL quando está na lista (URL alheia não apaga a escolha)
  const urlProjectId = urlProject?.id

  useEffect(() => {
    if (companyId && urlProjectId && urlProjectId !== stored) {
      setLastProjectId(companyId, urlProjectId)
    }
  }, [companyId, urlProjectId, stored, setLastProjectId])

  const select = useCallback(
    (projectId: string) => {
      if (companyId) setLastProjectId(companyId, projectId)
    },
    [companyId, setLastProjectId],
  )

  return {
    project,
    isPending: isLoading || (Boolean(companyId) && projects.isPending),
    select,
  }
}
