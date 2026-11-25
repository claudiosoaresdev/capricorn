import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useCooldown } from './use-cooldown'

describe('useCooldown', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('começa contando e chega a zero de segundo em segundo', () => {
    const { result } = renderHook(() => useCooldown(3))
    expect(result.current.secondsLeft).toBe(3)

    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.secondsLeft).toBe(2)

    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.secondsLeft).toBe(0)

    act(() => vi.advanceTimersByTime(5000))
    expect(result.current.secondsLeft).toBe(0)
  })

  it('restart volta ao início', () => {
    const { result } = renderHook(() => useCooldown(60))
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.secondsLeft).toBe(0)

    act(() => result.current.restart())
    expect(result.current.secondsLeft).toBe(60)
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current.secondsLeft).toBe(59)
  })
})
