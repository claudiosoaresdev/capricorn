import { describe, expect, it } from 'vitest'

import { RANK_DEFAULT_ACTIONS, RANK_ORDER, RANKS, ROLES } from './constants.ts'

describe('constants', () => {
  it('lista papéis e ranks em ordem', () => {
    expect(ROLES).toEqual(['owner', 'admin', 'member'])
    expect(RANKS).toEqual([
      'recruit',
      'operator',
      'specialist',
      'elite',
      'legend',
    ])
    expect(RANKS.map((rank) => RANK_ORDER[rank])).toEqual([0, 1, 2, 3, 4])
  })

  it.each([
    ['recruit', ['read']],
    ['operator', ['read', 'edit']],
    ['specialist', ['read', 'edit', 'run_command']],
    ['elite', ['read', 'edit', 'run_command', 'push']],
    [
      'legend',
      ['read', 'edit', 'run_command', 'push', 'merge', 'plan', 'hire'],
    ],
  ] as const)('%s tem as ações padrão cumulativas', (rank, actions) => {
    expect(RANK_DEFAULT_ACTIONS[rank]).toEqual(actions)
  })
})
