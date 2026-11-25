import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSecondsUntil } from './use-seconds-until'

describe('useSecondsUntil', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-25T18:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('conta até o instante pelo relógio e para em zero', () => {
    const { result } = renderHook(() =>
      useSecondsUntil('2026-11-25T18:02:00.000Z'),
    )
    expect(result.current).toBe(120)

    act(() => vi.advanceTimersByTime(12_000))
    expect(result.current).toBe(108)

    act(() => vi.advanceTimersByTime(200_000))
    expect(result.current).toBe(0)
  })

  it('recomeça quando o instante muda (novo código)', () => {
    const { result, rerender } = renderHook(
      ({ at }: { at: string | null }) => useSecondsUntil(at),
      { initialProps: { at: '2026-11-25T18:00:05.000Z' as string | null } },
    )
    act(() => vi.advanceTimersByTime(10_000))
    expect(result.current).toBe(0)

    rerender({ at: '2026-11-25T18:02:10.000Z' })
    expect(result.current).toBe(120)
  })

  it('sem instante: zero', () => {
    const { result } = renderHook(() => useSecondsUntil(null))
    expect(result.current).toBe(0)
  })
})
