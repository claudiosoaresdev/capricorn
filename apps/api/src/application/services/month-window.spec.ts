import { describe, expect, it } from 'vitest'

import { monthWindow } from './month-window.js'

describe('monthWindow', () => {
  it('02h00 UTC de 1º/12 ainda é novembro em São Paulo', () => {
    const w = monthWindow(new Date('2026-12-01T02:00:00Z'), 'America/Sao_Paulo')
    expect(w.label).toBe('2026-11')
    expect(w.start.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(w.end.toISOString()).toBe('2026-12-01T03:00:00.000Z')
    expect(w.daysLeft).toBe(1)
  })

  it('03h00 UTC de 1º/12 já é dezembro em São Paulo', () => {
    const w = monthWindow(new Date('2026-12-01T03:00:00Z'), 'America/Sao_Paulo')
    expect(w.label).toBe('2026-12')
    expect(w.start.toISOString()).toBe('2026-12-01T03:00:00.000Z')
    expect(w.end.toISOString()).toBe('2027-01-01T03:00:00.000Z')
    expect(w.daysLeft).toBe(31)
  })

  it('daysLeft arredonda para cima', () => {
    const w = monthWindow(
      new Date('2026-11-25T12:00:00-03:00'),
      'America/Sao_Paulo',
    )
    expect(w.daysLeft).toBe(6)
  })

  it('dezembro vira para janeiro do ano seguinte', () => {
    const w = monthWindow(new Date('2026-12-31T23:59:59Z'), 'UTC')
    expect(w.label).toBe('2026-12')
    expect(w.start.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(w.end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(w.daysLeft).toBe(1)
  })

  it('respeita o horário de verão do fuso (meia-noite local em cada ponta)', () => {
    // Nova York: novembro começa em EDT (-04) e dezembro em EST (-05)
    const w = monthWindow(new Date('2026-11-15T12:00:00Z'), 'America/New_York')
    expect(w.start.toISOString()).toBe('2026-11-01T04:00:00.000Z')
    expect(w.end.toISOString()).toBe('2026-12-01T05:00:00.000Z')
  })
})
