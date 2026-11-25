import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useCreateCompany } from './use-create-company'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useCreateCompany', () => {
  beforeEach(() => post.mockReset())

  it('POST /companies {name}, devolve o id e recarrega a sessão', async () => {
    post.mockResolvedValueOnce({
      data: { companyId: 'c1', membershipId: 'm1' },
    })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateCompany(), { wrapper })

    let created: unknown
    await act(async () => {
      created = await result.current.mutateAsync('Capricorn Labs')
    })

    expect(post).toHaveBeenCalledWith('/companies', { name: 'Capricorn Labs' })
    expect(created).toEqual({ companyId: 'c1', membershipId: 'm1' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })
})
