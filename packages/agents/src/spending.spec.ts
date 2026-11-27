import { describe, expect, it } from 'vitest'

import { spendingState } from './spending.ts'

describe('spendingState', () => {
  it.each([
    [0, null, 'unlimited'],
    [79.99, 100, 'ok'],
    [80, 100, 'warning'],
    [99.99, 100, 'warning'],
    [100, 100, 'exhausted'],
    [140, 100, 'exhausted'],
  ] as const)('gasto %s de limite %s → %s', (spent, limit, state) => {
    expect(spendingState(spent, limit)).toBe(state)
  })
})
