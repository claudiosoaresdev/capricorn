'use client'

import { useCallback } from 'react'

import { usePathname, useRouter } from '@/i18n/navigation'
import { samePageInProject } from '@/lib/company/paths'
import { useProjectStore } from '@/stores/project-store'

/**
 * Torna um projeto o atual: guarda a escolha da empresa e, numa tela de
 * projeto (`/projects/[projectId]/…`), abre a mesma tela no outro projeto — a
 * URL manda no `useCurrentProject`, então só guardar seria desfeito. Devolve
 * se navegou.
 */
export function useSelectProject(companyId: string | undefined) {
  const setLastProjectId = useProjectStore((state) => state.setLastProjectId)
  const pathname = usePathname()
  const router = useRouter()
  return useCallback(
    (projectId: string): boolean => {
      if (companyId) setLastProjectId(companyId, projectId)
      const next = samePageInProject(pathname, projectId)
      if (next) router.push(next)
      return next !== null
    },
    [companyId, setLastProjectId, pathname, router],
  )
}
