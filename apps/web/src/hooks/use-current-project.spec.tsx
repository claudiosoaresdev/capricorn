import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { sessionAs } from '@/testing/hire-fixtures'
import { threeProjects } from '@/testing/project-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { useCurrentProject } from './use-current-project'

const params = vi.hoisted(() => ({ value: {} as Record<string, string> }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => params.value }))
const session = vi.mocked(getCurrentUser)
const list = vi.mocked(listProjects)

function renderCurrent() {
  const { wrapper } = createHookWrapper()
  return renderHook(() => useCurrentProject(), { wrapper })
}

describe('useCurrentProject', () => {
  beforeEach(() => {
    session.mockReset()
    list.mockReset()
    params.value = {}
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
    session.mockResolvedValue(sessionAs('owner'))
    list.mockResolvedValue(threeProjects())
  })

  it('sem escolha: o primeiro da lista', async () => {
    const { result } = renderCurrent()
    expect(result.current.isPending).toBe(true)
    await waitFor(() => expect(result.current.project?.id).toBe('p1'))
    expect(result.current.isPending).toBe(false)
    expect(list).toHaveBeenCalledWith('c1')
  })

  it('o guardado da empresa quando ainda está na lista', async () => {
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.project?.id).toBe('p2'))
  })

  it('ignora o id guardado que saiu da lista', async () => {
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'removido' } })
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.project?.id).toBe('p1'))
  })

  it('a URL vence o guardado e vira o último escolhido', async () => {
    params.value = { projectId: 'p3' }
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.project?.id).toBe('p3'))
    await waitFor(() =>
      expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p3'),
    )
  })

  it('URL com projeto fora da lista não apaga o guardado', async () => {
    params.value = { projectId: 'alheio' }
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.project?.id).toBe('p2'))
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p2')
  })

  it('select guarda a escolha na empresa atual', async () => {
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.project?.id).toBe('p1'))
    act(() => result.current.select('p3'))
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({
      c1: 'p3',
    })
    await waitFor(() => expect(result.current.project?.id).toBe('p3'))
  })

  it('sem projetos: nenhum projeto', async () => {
    list.mockResolvedValue([])
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.project).toBeNull()
  })

  it('sem empresa: não busca, nada pendente e select não grava', async () => {
    session.mockResolvedValue({ ...sessionAs('owner'), companies: [] })
    const { result } = renderCurrent()
    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.project).toBeNull()
    act(() => result.current.select('p1'))
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({})
    expect(list).not.toHaveBeenCalled()
  })
})
