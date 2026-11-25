import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { createHookWrapper } from '@/testing/providers'

import {
  useDisableTwoFactor,
  useEnableTwoFactor,
  useRegenerateRecoveryCodes,
  useSetupTwoFactor,
  useTwoFactorStatus,
} from './use-two-factor'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

const codes = { recoveryCodes: ['k7qm-2x9d', 'p3ra-8vn4'] }

function setup() {
  const { wrapper, queryClient } = createHookWrapper()
  const status = renderHook(() => useTwoFactorStatus(), { wrapper })
  return { wrapper, queryClient, status }
}

describe('duas etapas', () => {
  beforeEach(() => post.mockReset())

  it('o estado começa desconhecido (o /me não diz se está ligada)', async () => {
    const { status } = setup()
    await waitFor(() => expect(status.result.current.data).toBe('unknown'))
  })

  it('setup: POST com a senha atual devolve URI e chave', async () => {
    post.mockResolvedValueOnce({
      data: { otpauthUri: 'otpauth://totp/x', secret: 'JBSW' },
    })
    const { wrapper } = setup()
    const { result } = renderHook(() => useSetupTwoFactor(), { wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync({ currentPassword: 'senha' })
    })

    expect(post).toHaveBeenCalledWith('/auth/2fa/setup', {
      currentPassword: 'senha',
    })
    expect(data).toEqual({ otpauthUri: 'otpauth://totp/x', secret: 'JBSW' })
  })

  it('setup com 403 forbidden: já estava ligada', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useSetupTwoFactor(), { wrapper })

    await act(() =>
      result.current
        .mutateAsync({ currentPassword: 'senha' })
        .catch(() => undefined),
    )

    await waitFor(() => expect(status.result.current.data).toBe('on'))
  })

  it('ligar: POST com o código devolve os códigos e marca ligada', async () => {
    post.mockResolvedValueOnce({ data: codes })
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useEnableTwoFactor(), { wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync({ code: '123456' })
    })

    expect(post).toHaveBeenCalledWith('/auth/2fa/enable', { code: '123456' })
    expect(data).toEqual(codes)
    await waitFor(() => expect(status.result.current.data).toBe('on'))
  })

  it('novos códigos: POST /auth/2fa/recovery-codes', async () => {
    post.mockResolvedValueOnce({ data: codes })
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useRegenerateRecoveryCodes(), {
      wrapper,
    })

    await act(() => result.current.mutateAsync({ code: '654321' }))

    expect(post).toHaveBeenCalledWith('/auth/2fa/recovery-codes', {
      code: '654321',
    })
    await waitFor(() => expect(status.result.current.data).toBe('on'))
  })

  it('novos códigos com 403 forbidden: estava desligada', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useRegenerateRecoveryCodes(), {
      wrapper,
    })

    await act(() =>
      result.current.mutateAsync({ code: '111111' }).catch(() => undefined),
    )

    await waitFor(() => expect(status.result.current.data).toBe('off'))
  })

  it('desligar com 403 forbidden: estava desligada', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useDisableTwoFactor(), { wrapper })

    await act(() =>
      result.current
        .mutateAsync({ currentPassword: 'x', code: '111111' })
        .catch(() => undefined),
    )

    await waitFor(() => expect(status.result.current.data).toBe('off'))
  })

  it('desligar: POST com senha e código e marca desligada', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useDisableTwoFactor(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ currentPassword: 'senha', code: '111111' }),
    )

    expect(post).toHaveBeenCalledWith('/auth/2fa/disable', {
      currentPassword: 'senha',
      code: '111111',
    })
    await waitFor(() => expect(status.result.current.data).toBe('off'))
  })

  it('outros erros não mudam o estado', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    const { wrapper, status } = setup()
    const { result } = renderHook(() => useEnableTwoFactor(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ code: '000000' }).catch(() => undefined),
    )

    expect(status.result.current.data).toBe('unknown')
  })
})
