import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import {
  PAIRING_POLL_MS,
  usePairingStatus,
  useStartPairing,
} from './use-pairing'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

describe('useStartPairing', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/pairing devolve id, código e validade', async () => {
    const pairing = {
      pairingId: 'p1',
      code: 'c0d3',
      expiresAt: '2026-11-25T18:02:00.000Z',
    }
    post.mockResolvedValueOnce({ status: 201, data: pairing })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useStartPairing(), { wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync()
    })

    expect(post).toHaveBeenCalledWith('/auth/pairing')
    expect(data).toEqual(pairing)
  })
})

describe('usePairingStatus', () => {
  beforeEach(() => {
    get.mockReset()
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })
  afterEach(() => vi.useRealTimers())

  it('consulta a cada 2 s enquanto pendente e para quando pareia', async () => {
    expect(PAIRING_POLL_MS).toBe(2000)
    get
      .mockResolvedValueOnce({ data: { status: 'pending' } })
      .mockResolvedValueOnce({ data: { status: 'pending' } })
      .mockResolvedValueOnce({
        data: { status: 'paired', deviceName: 'iPhone de Ana' },
      })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => usePairingStatus('p1', true), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data?.status).toBe('pending'))
    expect(get).toHaveBeenCalledWith('/auth/pairing/p1')

    await act(() => vi.advanceTimersByTimeAsync(2000))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    await waitFor(() => expect(result.current.data?.status).toBe('paired'))
    expect(result.current.data?.deviceName).toBe('iPhone de Ana')

    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('para ao expirar', async () => {
    get.mockResolvedValue({ data: { status: 'expired' } })
    const { wrapper } = createHookWrapper()
    renderHook(() => usePairingStatus('p1', true), { wrapper })

    await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('inativo (janela fechada ou relógio zerado) não consulta', async () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => usePairingStatus('p1', false), { wrapper })
    renderHook(() => usePairingStatus(null, true), { wrapper })

    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(get).not.toHaveBeenCalled()
  })

  it('falha de rede não para a consulta (tenta de novo em 2 s)', async () => {
    get
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce({ data: { status: 'pending' } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => usePairingStatus('p1', true), {
      wrapper,
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    await waitFor(() => expect(result.current.data?.status).toBe('pending'))
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('para de consultar ao desmontar (janela fechada)', async () => {
    get.mockResolvedValue({ data: { status: 'pending' } })
    const { wrapper } = createHookWrapper()
    const { unmount } = renderHook(() => usePairingStatus('p1', true), {
      wrapper,
    })
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1))

    unmount()
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(get).toHaveBeenCalledTimes(1)
  })
})
