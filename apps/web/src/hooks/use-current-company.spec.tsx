import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { useCompanyStore } from '@/stores/company-store'
import { createHookWrapper } from '@/testing/providers'

import { useCurrentCompany } from './use-current-company'

vi.mock('@/lib/api/client', () => ({ sessionApi: { get: vi.fn() } }))
const params = vi.hoisted(() => ({ value: {} as Record<string, string> }))
vi.mock('next/navigation', () => ({ useParams: () => params.value }))
const get = vi.mocked(sessionApi.get)

const me = (companies: { companyId: string; name: string }[]) => ({
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: companies.map((c) => ({ ...c, role: 'owner', projectIds: [] })),
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
})
const two = [
  { companyId: 'c1', name: 'Capricorn Labs' },
  { companyId: 'c2', name: 'Acme' },
]

describe('useCurrentCompany', () => {
  beforeEach(() => {
    get.mockReset()
    params.value = {}
    useCompanyStore.setState({ lastCompanyId: null })
  })

  it('sem escolha: a primeira empresa do /me', async () => {
    get.mockResolvedValueOnce({ data: me(two) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.company?.companyId).toBe('c1'))
    expect(result.current.companies).toHaveLength(2)
  })

  it('a última escolhida (store) quando ainda é da pessoa', async () => {
    useCompanyStore.setState({ lastCompanyId: 'c2' })
    get.mockResolvedValueOnce({ data: me(two) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.company?.companyId).toBe('c2'))
  })

  it('a da URL vence e vira a última escolhida', async () => {
    params.value = { companyId: 'c2' }
    useCompanyStore.setState({ lastCompanyId: 'c1' })
    get.mockResolvedValueOnce({ data: me(two) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.company?.companyId).toBe('c2'))
    await waitFor(() =>
      expect(useCompanyStore.getState().lastCompanyId).toBe('c2'),
    )
  })

  it('URL com empresa que não é da pessoa não vira a última escolhida', async () => {
    params.value = { companyId: 'alheia' }
    useCompanyStore.setState({ lastCompanyId: 'c2' })
    get.mockResolvedValueOnce({ data: me(two) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.company?.companyId).toBe('c2'))
    expect(useCompanyStore.getState().lastCompanyId).toBe('c2')
  })

  it('id guardado que não é mais da pessoa cai na primeira', async () => {
    useCompanyStore.setState({ lastCompanyId: 'removida' })
    get.mockResolvedValueOnce({ data: me(two) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.company?.companyId).toBe('c1'))
  })

  it('sem empresas: company null', async () => {
    get.mockResolvedValueOnce({ data: me([]) })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useCurrentCompany(), { wrapper })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.company).toBeNull()
  })
})
