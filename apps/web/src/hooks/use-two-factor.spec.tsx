import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import {
  useDisableTwoFactor,
  useEnableTwoFactor,
  useRegenerateRecoveryCodes,
  useSetupTwoFactor,
} from './use-two-factor'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

const codes = { recoveryCodes: ['k7qm-2x9d', 'p3ra-8vn4'] }

/** Variáveis de todas as mutações ainda no cache (para achar senhas). */
function cachedVariables(
  queryClient: ReturnType<typeof createHookWrapper>['queryClient'],
) {
  return JSON.stringify(
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state.variables),
  )
}

describe('duas etapas', () => {
  beforeEach(() => post.mockReset())

  it('setup: POST com a senha atual devolve URI e chave', async () => {
    post.mockResolvedValueOnce({
      data: { otpauthUri: 'otpauth://totp/x', secret: 'JBSW' },
    })
    const { wrapper } = createHookWrapper()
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

  it('setup com 403 (já ligada) recarrega a sessão para mostrar o estado', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useSetupTwoFactor(), { wrapper })

    await act(() =>
      result.current
        .mutateAsync({ currentPassword: 'senha' })
        .catch(() => undefined),
    )

    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('ligar: POST com o código devolve os códigos e recarrega a sessão', async () => {
    post.mockResolvedValueOnce({ data: codes })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useEnableTwoFactor(), { wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync({ code: '123456' })
    })

    expect(post).toHaveBeenCalledWith('/auth/2fa/enable', { code: '123456' })
    expect(data).toEqual(codes)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('novos códigos: POST /auth/2fa/recovery-codes e recarrega a sessão', async () => {
    post.mockResolvedValueOnce({ data: codes })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRegenerateRecoveryCodes(), {
      wrapper,
    })

    await act(() => result.current.mutateAsync({ code: '654321' }))

    expect(post).toHaveBeenCalledWith('/auth/2fa/recovery-codes', {
      code: '654321',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('desligar: POST com senha e código e recarrega a sessão', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDisableTwoFactor(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ currentPassword: 'senha', code: '111111' }),
    )

    expect(post).toHaveBeenCalledWith('/auth/2fa/disable', {
      currentPassword: 'senha',
      code: '111111',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('desligar com 403 (não estava ligada) também recarrega a sessão', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDisableTwoFactor(), { wrapper })

    await act(() =>
      result.current
        .mutateAsync({ currentPassword: 'x', code: '111111' })
        .catch(() => undefined),
    )

    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('código errado não recarrega nada', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useEnableTwoFactor(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ code: '000000' }).catch(() => undefined),
    )

    expect(invalidate).not.toHaveBeenCalled()
  })

  it('desligar não guarda a senha no cache de mutações', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useDisableTwoFactor(), {
      wrapper,
    })

    await act(() =>
      result.current.mutateAsync({
        currentPassword: 'senha-secreta-99',
        code: '111111',
      }),
    )
    unmount()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    expect(cachedVariables(queryClient)).not.toContain('senha-secreta-99')
  })
})
