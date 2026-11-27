'use client'

import { useTranslations } from 'next-intl'

import { useMutation } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'

import type { ProjectPermissions } from '@capricorn/agents'

import { queryClient } from '@/lib/query-client'
import { createProject } from '@/services/projects.service'

import { projectsQueryKey } from './use-projects'
import { waitForRunnerRequest } from './use-runner-request'
import { useSelectProject } from './use-select-project'
import { sessionQueryKey } from './use-session'

export type OpenProjectInput = {
  name: string
  path: string
  permissions: ProjectPermissions
}

/** O `projectId` do 409 `project_exists`, ou `null`. */
function existingProjectIdOf(error: unknown): string | null {
  if (!isAxiosError(error)) return null
  const data: unknown = error.response?.data
  if (
    typeof data === 'object' &&
    data !== null &&
    'code' in data &&
    data.code === 'project_exists' &&
    'projectId' in data &&
    typeof data.projectId === 'string'
  ) {
    return data.projectId
  }
  return null
}

/**
 * Abrir uma pasta como projeto: `POST /projects` com `{ name, path,
 * permissions }` e depois acompanha o `linkRequestId` (o runner liga a pasta).
 * Ao terminar, recarrega `projects` e o `/me`, deixa o projeto como o atual
 * (numa tela de projeto, abre a mesma tela nele) e
 * mostra o toast "{nome} aberto." — se o runner não ligou a pasta, o projeto
 * existe sem computador: fica escolhido mesmo assim, com um aviso. 409
 * `project_exists` devolve o `existingProjectId` para oferecer "Ir para o
 * projeto".
 */
export function useOpenProject(
  companyId: string | undefined,
  { onOpened }: { onOpened?: (projectId: string) => void } = {},
) {
  const t = useTranslations('shell.openProject')
  const selectProject = useSelectProject(companyId)

  const mutation = useMutation({
    mutationFn: async (input: OpenProjectInput) => {
      const project = await createProject(companyId as string, input)
      if (!project.linkRequestId) return { project, linked: true }
      const link = await waitForRunnerRequest(
        companyId as string,
        project.linkRequestId,
      ).catch(() => null)
      return { project, linked: link?.status === 'done' }
    },
    onSuccess: ({ project, linked }) => {
      const company = companyId as string
      void queryClient.invalidateQueries({
        queryKey: projectsQueryKey(company),
      })
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      selectProject(project.id)
      if (linked) toast.success(t('opened', { name: project.name }))
      else toast.error(t('linkFailed', { name: project.name }))
      onOpened?.(project.id)
    },
  })

  return {
    open: (input: OpenProjectInput) => mutation.mutate(input),
    /** O `POST` ou a ligação da pasta em andamento: "Abrir projeto" desligado. */
    isOpening: mutation.isPending,
    error: mutation.error,
    existingProjectId: existingProjectIdOf(mutation.error),
    /** Esquece o erro do último `POST` (trocou de pasta ou voltou). */
    reset: () => mutation.reset(),
  }
}
