import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useResendVerification } from './use-resend-verification'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useResendVerification', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/verify-email/resend sem corpo', async () => {
    post.mockResolvedValueOnce({ status: 202 })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useResendVerification(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(post).toHaveBeenCalledWith('/auth/verify-email/resend')
  })
})
