import { describe, expect, it } from 'vitest'

import {
  AGENT_NAME_BANK,
  drawAgentName,
  drawAgentNameFrom,
  nameKey,
} from './names'

describe('nameKey', () => {
  it('trims, collapses spaces and lowercases', () => {
    expect(nameKey('  IARA  2 ')).toBe('iara 2')
  })
})

describe('AGENT_NAME_BANK', () => {
  it('has at least 120 distinct short names, without Capri', () => {
    const keys = AGENT_NAME_BANK.map(nameKey)
    expect(AGENT_NAME_BANK.length).toBeGreaterThanOrEqual(120)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).not.toContain('capri')
    for (const name of AGENT_NAME_BANK) {
      expect(name).toBe(name.trim())
      expect(name.length).toBeLessThanOrEqual(10)
    }
  })

  it.each(['Iara', 'Kim', 'Rook', 'Vera', 'Bento', 'Nyx'])('has %s', (n) => {
    expect(AGENT_NAME_BANK).toContain(n)
  })
})

describe('drawAgentNameFrom', () => {
  it('skips taken keys case-insensitively', () => {
    expect(drawAgentNameFrom(['Iara', 'Kim'], new Set(['iara']), () => 0)).toBe(
      'Kim',
    )
  })

  it('draws among the free names with the injected random', () => {
    const bank = ['A', 'B', 'C', 'D']
    expect(drawAgentNameFrom(bank, new Set(['b']), () => 0)).toBe('A')
    expect(drawAgentNameFrom(bank, new Set(['b']), () => 0.5)).toBe('C')
    expect(drawAgentNameFrom(bank, new Set(['b']), () => 0.999)).toBe('D')
  })

  it('always treats capri as taken', () => {
    expect(drawAgentNameFrom(['Capri', 'Kim'], new Set(), () => 0)).toBe('Kim')
  })

  it('suffixes when the bank is exhausted', () => {
    expect(
      drawAgentNameFrom(['Iara'], new Set(['iara', 'iara 2']), () => 0),
    ).toBe('Iara 3')
    expect(drawAgentNameFrom(['Iara'], new Set(['iara']), () => 0)).toBe(
      'Iara 2',
    )
  })
})

describe('drawAgentName', () => {
  it('draws from the bank and avoids taken names and capri', () => {
    const taken = new Set(AGENT_NAME_BANK.slice(1).map(nameKey))
    expect(drawAgentName(taken, () => 0.7)).toBe(AGENT_NAME_BANK[0])
    const name = drawAgentName(new Set(), () => 0.3)
    expect(AGENT_NAME_BANK).toContain(name)
  })

  it('suffixes once the whole bank is taken', () => {
    const taken = new Set(AGENT_NAME_BANK.map(nameKey))
    expect(drawAgentName(taken, () => 0)).toBe(`${AGENT_NAME_BANK[0]} 2`)
  })
})
