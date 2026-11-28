import { describe, expect, it } from 'vitest'

import { relativeUnit } from './relative-time'

describe('relativeUnit', () => {
  it('minutos até 1 h, horas até 1 dia, depois dias', () => {
    expect(relativeUnit(5 * 60_000)).toBe('minute')
    expect(relativeUnit(60 * 60_000)).toBe('hour')
    expect(relativeUnit(23 * 60 * 60_000)).toBe('hour')
    expect(relativeUnit(24 * 60 * 60_000)).toBe('day')
  })
})
