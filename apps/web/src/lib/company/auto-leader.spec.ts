import { describe, expect, it } from 'vitest'

import { agentCard } from '@/testing/team-fixtures'

import { autoLeaderOf } from './auto-leader'

describe('autoLeaderOf', () => {
  it('maior rank que pode liderar; empate pelo contratado primeiro', () => {
    const qa = agentCard({ id: 'qa', rank: 'elite', canLeadSquad: false })
    const late = agentCard({
      id: 'late',
      rank: 'operator',
      canLeadSquad: true,
      hiredAt: '2026-11-02T00:00:00.000Z',
    })
    const early = agentCard({
      id: 'early',
      rank: 'operator',
      canLeadSquad: true,
      hiredAt: '2026-11-01T00:00:00.000Z',
    })
    expect(autoLeaderOf([qa, late, early])).toBe(early)
  })

  it('ninguém lidera: undefined', () => {
    expect(autoLeaderOf([agentCard()])).toBeUndefined()
    expect(autoLeaderOf([])).toBeUndefined()
  })
})
