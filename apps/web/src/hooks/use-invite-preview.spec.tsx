import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { createHookWrapper } from '@/testing/providers'

import { useInvitePreview } from './use-invite-preview'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
const get = vi.mocked(api.get)

const preview = {
  companyName: 'Capricorn Labs',
  inviterName: 'Claudio Soares',
  role: 'member',
  email: 'bia@exemplo.com',
}

describe('useInvitePreview', () => {
  beforeEach(() => get.mockReset())

  it('GET /invites/preview com o token na query', async () => {
    get.mockResolvedValueOnce({ data: preview })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useInvitePreview('tok-1'), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data).toEqual(preview))
    expect(get).toHaveBeenCalledWith('/invites/preview', {
      params: { token: 'tok-1' },
    })
  })

  it('o token não aparece na chave do cache', async () => {
    get.mockResolvedValueOnce({ data: preview })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useInvitePreview('tok-secreto'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    const keys = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    )
    expect(keys).not.toContain('tok-secreto')
  })

  it('some do cache ao desmontar (gcTime 0)', async () => {
    get.mockResolvedValueOnce({ data: preview })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useInvitePreview('tok-1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    unmount()
    await waitFor(() =>
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0),
    )
  })

  it('convite inválido: erro sem nova tentativa', async () => {
    get.mockRejectedValueOnce(apiError(401, 'invalid_token'))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useInvitePreview('tok-1'), {
      wrapper,
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('sem token não chama a API', () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => useInvitePreview(null), { wrapper })
    expect(get).not.toHaveBeenCalled()
  })
})
