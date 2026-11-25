import { describe, expect, it } from 'vitest'

import { formatCountdown, secondsUntil } from './countdown'

describe('countdown', () => {
  it('formata m:ss', () => {
    expect(formatCountdown(120)).toBe('2:00')
    expect(formatCountdown(108)).toBe('1:48')
    expect(formatCountdown(5)).toBe('0:05')
    expect(formatCountdown(0)).toBe('0:00')
  })

  it('segundos até um instante, arredondando para cima e nunca negativo', () => {
    const now = Date.parse('2026-11-25T18:00:00.000Z')
    expect(secondsUntil('2026-11-25T18:02:00.000Z', now)).toBe(120)
    expect(secondsUntil('2026-11-25T18:00:00.400Z', now)).toBe(1)
    expect(secondsUntil('2026-11-25T17:59:00.000Z', now)).toBe(0)
    expect(secondsUntil('não é data', now)).toBe(0)
  })
})
