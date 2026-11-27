'use client'

import { useQuery } from '@tanstack/react-query'

import { listProjects } from '@/services/projects.service'

/** A situação muda com as execuções e os pedidos; o menu confere sozinho. */
export const PROJECTS_REFETCH_MS = 10_000

export const projectsQueryKey = (companyId: string) =>
  ['companies', companyId, 'projects'] as const

/** `GET /companies/:companyId/projects`: os projetos ao alcance da pessoa. */
export function useProjects(companyId: string | undefined) {
  return useQuery({
    queryKey: projectsQueryKey(companyId ?? ''),
    queryFn: () => listProjects(companyId as string),
    enabled: Boolean(companyId),
    refetchInterval: PROJECTS_REFETCH_MS,
  })
}
