import { describe, expect, it } from 'vitest'

import { MAX_CONCURRENT_RUNS, RunRegistry } from './run-registry.js'

describe('RunRegistry', () => {
  it('allows 3 runs by default and refuses a slot to an already aborted run', async () => {
    expect(MAX_CONCURRENT_RUNS).toBe(3)
    const runs = new RunRegistry()
    const free = new AbortController().signal
    expect(await runs.acquire(free)).toBe(true)
    expect(await runs.acquire(AbortSignal.abort())).toBe(false)
    expect(runs.cancel('nenhum')).toBe(false)
    const r1 = runs.register('r1')
    expect(runs.cancel('r1')).toBe(true)
    expect(r1.signal.aborted).toBe(true)
    const r2 = runs.register('r2')
    const r3 = runs.register('r3')
    runs.cancelAll()
    expect([r2.signal.aborted, r3.signal.aborted]).toEqual([true, true])
  })
})
