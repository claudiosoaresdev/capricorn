import { act, renderHook, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_PROJECT_PERMISSIONS } from '@capricorn/agents'

import { createProject } from '@/services/projects.service'
import { getRunnerRequest } from '@/services/runner.service'
import { useProjectStore } from '@/stores/project-store'
import { createHookWrapper } from '@/testing/providers'

import { useOpenProject } from './use-open-project'
import { projectsQueryKey } from './use-projects'
import { sessionQueryKey } from './use-session'

vi.mock('@/services/projects.service', () => ({ createProject: vi.fn() }))
vi.mock('@/services/runner.service', () => ({
  createRunnerRequest: vi.fn(),
  getRunnerRequest: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const nav = vi.hoisted(() => ({ pathname: '/', push: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}))
const create = vi.mocked(createProject)
const get = vi.mocked(getRunnerRequest)

const input = {
  name: 'web',
  path: '~/code/web',
  permissions: DEFAULT_PROJECT_PERMISSIONS,
}
const linkView = (status: 'done' | 'failed' | 'expired') => ({
  id: 'rq1',
  kind: 'link' as const,
  status,
  result: status === 'done' ? {} : null,
  error: null,
})

const conflict = (data: object) =>
  new AxiosError('409', 'ERR', undefined, undefined, {
    status: 409,
    statusText: 'Conflict',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  })

function renderOpen(onOpened = vi.fn()) {
  const { wrapper, queryClient } = createHookWrapper()
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const hook = renderHook(() => useOpenProject('c1', { onOpened }), {
    wrapper,
  })
  return { ...hook, invalidate, onOpened }
}

describe('useOpenProject', () => {
  beforeEach(() => {
    create.mockReset()
    get.mockReset()
    vi.mocked(toast.success).mockReset()
    vi.mocked(toast.error).mockReset()
    useProjectStore.setState({ lastProjectIdByCompany: {} })
    nav.pathname = '/'
    nav.push.mockReset()
  })

  it('numa tela de projeto, abre a mesma tela no projeto novo', async () => {
    nav.pathname = '/projects/p1/agents/a1'
    create.mockResolvedValueOnce({
      id: 'p9',
      name: 'web',
      linkRequestId: 'rq1',
    })
    get.mockResolvedValueOnce(linkView('done'))
    const { result, onOpened } = renderOpen()
    act(() => result.current.open(input))
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('p9'))
    expect(nav.push).toHaveBeenCalledWith('/projects/p9/agents/a1')
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p9')
  })

  it('POST, acompanha o link e, no done, recarrega, escolhe e avisa', async () => {
    let resolveCreate: (
      value: Awaited<ReturnType<typeof createProject>>,
    ) => void = () => {}
    create.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve
      }),
    )
    get.mockResolvedValueOnce(linkView('done'))
    const { result, invalidate, onOpened } = renderOpen()

    act(() => result.current.open(input))
    await waitFor(() => expect(result.current.isOpening).toBe(true))
    expect(create).toHaveBeenCalledWith('c1', input)

    act(() => resolveCreate({ id: 'p9', name: 'web', linkRequestId: 'rq1' }))
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('p9'))
    expect(get).toHaveBeenCalledWith('c1', 'rq1')
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectsQueryKey('c1'),
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({
      c1: 'p9',
    })
    expect(toast.success).toHaveBeenCalledWith('web aberto.')
    expect(result.current.isOpening).toBe(false)
    // fora de tela de projeto: só guarda a escolha
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('sem linkRequestId termina logo', async () => {
    create.mockResolvedValueOnce({ id: 'p9', name: 'web', linkRequestId: null })
    const { result, onOpened } = renderOpen()
    act(() => result.current.open(input))
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('p9'))
    expect(get).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledWith('web aberto.')
  })

  it.each(['failed', 'expired'] as const)(
    'link %s: o projeto existe sem computador; escolhe e avisa o erro',
    async (status) => {
      create.mockResolvedValueOnce({
        id: 'p9',
        name: 'web',
        linkRequestId: 'rq1',
      })
      get.mockResolvedValueOnce(linkView(status))
      const { result, onOpened } = renderOpen()
      act(() => result.current.open(input))
      await waitFor(() => expect(onOpened).toHaveBeenCalledWith('p9'))
      expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p9')
      expect(toast.error).toHaveBeenCalledWith(
        'web aberto, mas o runner não ligou a pasta a este computador.',
      )
      expect(toast.success).not.toHaveBeenCalled()
    },
  )

  it('consulta do link falhando conta como não ligado', async () => {
    create.mockResolvedValueOnce({
      id: 'p9',
      name: 'web',
      linkRequestId: 'rq1',
    })
    get.mockRejectedValueOnce(new Error('rede'))
    const { result, onOpened } = renderOpen()
    act(() => result.current.open(input))
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('p9'))
    expect(toast.error).toHaveBeenCalled()
  })

  it('409 project_exists devolve o projectId', async () => {
    create.mockRejectedValueOnce(
      conflict({ code: 'project_exists', message: 'x', projectId: 'p1' }),
    )
    const { result, onOpened } = renderOpen()
    act(() => result.current.open(input))
    await waitFor(() => expect(result.current.existingProjectId).toBe('p1'))
    expect(result.current.error).toBeInstanceOf(AxiosError)
    expect(onOpened).not.toHaveBeenCalled()

    act(() => result.current.reset())
    await waitFor(() => expect(result.current.existingProjectId).toBeNull())
    expect(result.current.error).toBeNull()
  })

  it.each([
    ['outro código', conflict({ code: 'runner_offline', message: 'x' })],
    ['sem projectId', conflict({ code: 'project_exists', message: 'x' })],
    ['sem corpo', conflict({})],
    ['erro que não é do axios', new Error('x')],
  ])('%s: sem existingProjectId', async (_, error) => {
    create.mockRejectedValueOnce(error)
    const { result } = renderOpen()
    act(() => result.current.open(input))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.existingProjectId).toBeNull()
  })

  it('sem onOpened também funciona', async () => {
    create.mockResolvedValueOnce({ id: 'p9', name: 'web', linkRequestId: null })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useOpenProject('c1'), { wrapper })
    act(() => result.current.open(input))
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
  })
})
