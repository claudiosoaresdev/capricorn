import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PLAN_SWEEP_INTERVAL_MS, startPlanSweeper } from './plan-sweeper.js'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('startPlanSweeper', () => {
  it('runs every 5 s by default and stops on stop', async () => {
    expect(PLAN_SWEEP_INTERVAL_MS).toBe(5_000)
    const execute = vi.fn().mockResolvedValue(undefined)
    const log = { error: vi.fn() }

    const sweeper = startPlanSweeper({ execute }, undefined, log)
    expect(execute).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(execute).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(execute).toHaveBeenCalledTimes(3)

    await sweeper.stop()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(execute).toHaveBeenCalledTimes(3)
    expect(log.error).not.toHaveBeenCalled()
  })

  it('plan sweeper runs one round at a time', async () => {
    let finish!: () => void
    const execute = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )

    const sweeper = startPlanSweeper({ execute }, 1_000, { error: vi.fn() })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(execute).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(execute).toHaveBeenCalledTimes(2)
    finish()
    await sweeper.stop()
  })

  it('stop waits for the round in progress', async () => {
    let finish!: () => void
    const execute = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )

    const sweeper = startPlanSweeper({ execute }, 1_000, { error: vi.fn() })
    await vi.advanceTimersByTimeAsync(1_000)

    let stopped = false
    const stopping = sweeper.stop().then(() => {
      stopped = true
    })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(stopped).toBe(false)
    expect(execute).toHaveBeenCalledTimes(1)

    finish()
    await stopping
    expect(stopped).toBe(true)
  })

  it('an error goes to the log and the next round runs', async () => {
    const boom = new Error('banco caiu')
    const execute = vi
      .fn()
      .mockRejectedValueOnce(boom)
      .mockResolvedValue(undefined)
    const log = { error: vi.fn() }

    const sweeper = startPlanSweeper({ execute }, 1_000, log)
    await vi.advanceTimersByTimeAsync(2_000)

    expect(log.error).toHaveBeenCalledWith(
      { err: boom },
      'falha ao avançar os planos',
    )
    expect(execute).toHaveBeenCalledTimes(2)
    await sweeper.stop()
  })
})
