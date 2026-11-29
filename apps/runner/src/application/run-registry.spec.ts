import { describe, expect, it } from 'vitest'

import {
  FINISHED_RUNS_LIMIT,
  MAX_CONCURRENT_RUNS,
  RunnerGone,
  RunRegistry,
} from './run-registry.js'

const free = () => new AbortController().signal
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

describe('RunRegistry', () => {
  it('allows 3 runs by default and refuses a slot to an already aborted run', async () => {
    expect(MAX_CONCURRENT_RUNS).toBe(3)
    const runs = new RunRegistry()
    expect(await runs.acquire(free(), 'a1')).toBe(true)
    expect(await runs.acquire(free(), 'a2')).toBe(true)
    expect(await runs.acquire(free(), 'a3')).toBe(true)
    expect(await runs.acquire(AbortSignal.abort(), 'a4')).toBe(false)
    expect(runs.cancel('nenhum')).toBe(false)
    const r1 = runs.register('r1')
    expect(runs.cancel('r1')).toBe(true)
    expect(r1.signal.aborted).toBe(true)
    const r2 = runs.register('r2')
    const r3 = runs.register('r3')
    runs.cancelAll()
    expect([r2.signal.aborted, r3.signal.aborted]).toEqual([true, true])
  })

  it('abandon aborts the run with RunnerGone, and cancelAll keeps that reason', () => {
    const runs = new RunRegistry()
    expect(runs.abandon('nenhum')).toBe(false)
    const r1 = runs.register('r1')
    expect(runs.abandon('r1')).toBe(true)
    runs.cancelAll()
    expect(r1.signal.reason).toBeInstanceOf(RunnerGone)
  })

  it('second run of the same agent waits while another agent runs', async () => {
    const runs = new RunRegistry()
    expect(await runs.acquire(free(), 'a1')).toBe(true)
    let second: boolean | undefined
    void runs.acquire(free(), 'a1').then((got) => (second = got))
    // há vaga global, mas o agente está ocupado: outro agente passa na frente
    expect(await runs.acquire(free(), 'a2')).toBe(true)
    await tick()
    expect(second).toBeUndefined()

    runs.release('a2')
    await tick()
    expect(second).toBeUndefined()

    runs.release('a1')
    await tick()
    expect(second).toBe(true)
  })

  it('release(agentId) lets the queued run of that agent in, FIFO among the others', async () => {
    const runs = new RunRegistry(2)
    expect(await runs.acquire(free(), 'a1')).toBe(true)
    expect(await runs.acquire(free(), 'a2')).toBe(true)
    const order: string[] = []
    const queue = (label: string, agentId: string) =>
      runs.acquire(free(), agentId).then((got) => {
        if (got) order.push(label)
      })
    void queue('a1#2', 'a1')
    void queue('a3', 'a3')
    void queue('a4', 'a4')
    await tick()
    expect(order).toEqual([])

    // a vaga do a2 vai para o primeiro da fila que pode entrar: o a1#2 está com o agente ocupado
    runs.release('a2')
    await tick()
    expect(order).toEqual(['a3'])

    // a vaga do a1 vai para o próximo dele, que chegou antes do a4
    runs.release('a1')
    await tick()
    expect(order).toEqual(['a3', 'a1#2'])

    runs.release('a3')
    await tick()
    expect(order).toEqual(['a3', 'a1#2', 'a4'])
  })

  it('aborted while queued leaves without taking the slot', async () => {
    const runs = new RunRegistry(1)
    expect(await runs.acquire(free(), 'a1')).toBe(true)
    const leaving = new AbortController()
    const left = runs.acquire(leaving.signal, 'a2')
    let next: boolean | undefined
    void runs.acquire(free(), 'a3').then((got) => (next = got))
    leaving.abort()
    expect(await left).toBe(false)

    runs.release('a1')
    await tick()
    expect(next).toBe(true)
    // a vaga é do a3: o a2 (que saiu) não a ocupou
    let after: boolean | undefined
    void runs.acquire(free(), 'a2').then((got) => (after = got))
    await tick()
    expect(after).toBeUndefined()
    runs.release('a3')
    await tick()
    expect(after).toBe(true)
  })

  it('knows a run while it is registered and after it finished, forgetting the oldest past the limit', () => {
    expect(FINISHED_RUNS_LIMIT).toBe(1000)
    const runs = new RunRegistry(3, 2)
    expect(runs.known('r1')).toBe(false)
    runs.register('r1')
    expect(runs.known('r1')).toBe(true)
    runs.unregister('r1')
    expect(runs.known('r1')).toBe(true)
    runs.register('r2')
    runs.unregister('r2')
    runs.register('r3')
    runs.unregister('r3')
    // limite 2: o mais antigo sai
    expect(['r1', 'r2', 'r3'].map((runId) => runs.known(runId))).toEqual([
      false,
      true,
      true,
    ])
  })
})
