import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startApprovalSweeper } from './approval-sweeper.js'

const RESULT = { expired: 0, executed: 0, failed: 0 }

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('startApprovalSweeper', () => {
  it('roda a cada intervalo (5 s por padrão) e para no stop', async () => {
    const execute = vi.fn().mockResolvedValue(RESULT)
    const log = { error: vi.fn() }

    const sweeper = startApprovalSweeper({ execute }, undefined, log)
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

  it('não sobrepõe rodadas: espera a anterior terminar', async () => {
    let finish!: () => void
    const execute = vi.fn(
      () =>
        new Promise<typeof RESULT>((resolve) => {
          finish = () => resolve(RESULT)
        }),
    )

    const sweeper = startApprovalSweeper({ execute }, 1_000, { error: vi.fn() })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(execute).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(execute).toHaveBeenCalledTimes(2)
    finish()
    await sweeper.stop()
  })

  it('stop espera a rodada em andamento terminar', async () => {
    let finish!: () => void
    const execute = vi.fn(
      () =>
        new Promise<typeof RESULT>((resolve) => {
          finish = () => resolve(RESULT)
        }),
    )

    const sweeper = startApprovalSweeper({ execute }, 1_000, { error: vi.fn() })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(execute).toHaveBeenCalledTimes(1)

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

  it('erro numa rodada vai para o log e a próxima roda normalmente', async () => {
    const boom = new Error('banco caiu')
    const execute = vi
      .fn()
      .mockRejectedValueOnce(boom)
      .mockResolvedValue(RESULT)
    const log = { error: vi.fn() }

    const sweeper = startApprovalSweeper({ execute }, 1_000, log)
    await vi.advanceTimersByTimeAsync(2_000)

    expect(log.error).toHaveBeenCalledWith(
      { err: boom },
      'falha ao processar os pedidos do Sua vez',
    )
    expect(execute).toHaveBeenCalledTimes(2)
    await sweeper.stop()
  })
})
