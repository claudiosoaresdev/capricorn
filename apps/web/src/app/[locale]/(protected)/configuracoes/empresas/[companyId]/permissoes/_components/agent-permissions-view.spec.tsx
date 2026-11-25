import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderWithProviders } from '@/testing/providers'

import { AgentPermissionsView } from './agent-permissions-view'

const cellsOf = (rank: string) => {
  const header = screen.getByRole('rowheader', { name: new RegExp(rank) })
  const row = header.closest('tr')
  if (!row) throw new Error(rank)
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.getAttribute('aria-label'))
}

describe('AgentPermissionsView', () => {
  it('matriz só leitura: ranks × ações com os rótulos traduzidos', () => {
    renderWithProviders(<AgentPermissionsView />)

    expect(
      screen.getByRole('heading', { name: 'Permissões dos agentes' }),
    ).toBeDefined()
    expect(
      screen.getAllByRole('columnheader').map((header) => header.textContent),
    ).toEqual([
      'Rank',
      'Lê',
      'Edita',
      'Comandos',
      'Push',
      'Merge',
      'Planos',
      'Contratar',
    ])
    expect(cellsOf('Recruta')).toEqual([
      'Pode',
      'Não tem',
      'Não tem',
      'Não tem',
      'Não tem',
      'Não tem',
      'Pede',
    ])
    expect(cellsOf('Elite')).toEqual([
      'Pode',
      'Pode',
      'Pode',
      'Pode',
      'Não tem',
      'Não tem',
      'Pede',
    ])
    expect(cellsOf('Lenda')).toEqual([
      'Pode',
      'Pode',
      'Pode',
      'Pode',
      'Pode',
      'Pode',
      'Pede',
    ])
    expect(screen.getByText(/ainda não se editam por aqui/)).toBeDefined()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
