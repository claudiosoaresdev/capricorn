import { describe, expect, it } from 'vitest'

import { agentPermissionMatrix } from './agent-permissions'

describe('agentPermissionMatrix', () => {
  const matrix = agentPermissionMatrix()
  const cell = (rank: string, action: string) =>
    matrix.rows
      .find((row) => row.rank === rank)
      ?.cells.find((c) => c.action === action)?.value

  it('linhas por rank (recruta → lenda) e colunas pelas ações', () => {
    expect(matrix.rows.map((row) => [row.rank, row.level])).toEqual([
      ['recruit', 1],
      ['operator', 2],
      ['specialist', 3],
      ['elite', 4],
      ['legend', 5],
    ])
    expect(matrix.actions).toEqual([
      'read',
      'edit',
      'run_command',
      'push',
      'merge',
      'plan',
      'hire',
    ])
  })

  it('padrão cumulativo do rank; o que o rank não tem é "—"', () => {
    expect(cell('recruit', 'read')).toBe('allow')
    expect(cell('recruit', 'edit')).toBe('none')
    expect(cell('specialist', 'run_command')).toBe('allow')
    expect(cell('specialist', 'push')).toBe('none')
    expect(cell('elite', 'push')).toBe('allow')
    expect(cell('elite', 'merge')).toBe('none')
    expect(cell('legend', 'merge')).toBe('allow')
    expect(cell('legend', 'plan')).toBe('allow')
  })

  it('"Contratar" sempre pede, inclusive para a Lenda', () => {
    for (const row of matrix.rows) {
      expect(cell(row.rank, 'hire')).toBe('ask')
    }
  })
})
