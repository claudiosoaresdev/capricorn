import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useProjectStore } from '@/stores/project-store'

import { useSelectProject } from './use-select-project'

const nav = vi.hoisted(() => ({ pathname: '/', push: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}))

describe('useSelectProject', () => {
  beforeEach(() => {
    nav.pathname = '/'
    nav.push.mockReset()
    useProjectStore.setState({ lastProjectIdByCompany: {} })
  })

  it('fora de tela de projeto: só guarda a escolha', () => {
    const { result } = renderHook(() => useSelectProject('c1'))
    let navigated = true
    act(() => {
      navigated = result.current('p2')
    })
    expect(navigated).toBe(false)
    expect(nav.push).not.toHaveBeenCalled()
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({
      c1: 'p2',
    })
  })

  it('numa tela de projeto: guarda e abre a mesma tela no outro projeto', () => {
    nav.pathname = '/projects/p1/agents/a1'
    const { result } = renderHook(() => useSelectProject('c1'))
    let navigated = false
    act(() => {
      navigated = result.current('p2')
    })
    expect(navigated).toBe(true)
    expect(nav.push).toHaveBeenCalledWith('/projects/p2/agents/a1')
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p2')
  })

  it('sem empresa não guarda nada', () => {
    const { result } = renderHook(() => useSelectProject(undefined))
    act(() => {
      result.current('p2')
    })
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({})
  })
})
