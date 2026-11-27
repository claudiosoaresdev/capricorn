import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useCreateRole } from './use-create-role'
import { rolesQueryKey } from './use-roles'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))

describe('useCreateRole', () => {
  it('POST da função e recarrega as funções', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { role: { id: 'r9' } } })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateRole('c1'), { wrapper })
    const input = {
      title: 'Analista de CRM',
      sector: 'marketing' as const,
      summary: 'Cuida da base.',
      responsibilities: ['Segmentos'],
      tools: [],
      starterSkills: [],
      canLeadSquad: true,
    }

    await act(() => result.current.mutateAsync(input))

    expect(api.post).toHaveBeenCalledWith('/companies/c1/roles', input)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: rolesQueryKey('c1') })
  })
})
