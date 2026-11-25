import { useState } from 'react'

import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { DeviceSession } from '@/lib/api/types'
import { renderWithProviders } from '@/testing/providers'

import { DevicesTable } from './devices-table'

const now = new Date('2026-11-25T18:00:00.000Z')
vi.mock('next-intl', async (original) => ({
  ...(await original<typeof import('next-intl')>()),
  useNow: () => now,
}))

const sessions: DeviceSession[] = [
  {
    id: 'old',
    deviceName: 'Mac mini do escritório',
    deviceKind: 'desktop',
    lastUsedAt: '2026-11-13T18:00:00.000Z',
    current: false,
  },
  {
    id: 'me',
    deviceName: 'MacBook do Claudio',
    deviceKind: 'desktop',
    lastUsedAt: '2026-11-25T17:59:30.000Z',
    current: true,
  },
  {
    id: 'phone',
    deviceName: 'iPhone de Claudio',
    deviceKind: 'mobile',
    lastUsedAt: '2026-11-25T16:00:00.000Z',
    current: false,
  },
]

function renderTable(sort: 'recentes' | 'antigos' = 'recentes') {
  const handlers = {
    onSortChange: vi.fn(),
    onRename: vi.fn(),
    onRevoke: vi.fn(),
    onSignOut: vi.fn(),
  }
  renderWithProviders(
    <DevicesTable sessions={sessions} sort={sort} {...handlers} />,
  )
  return handlers
}

function deviceNames() {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getByTestId('device-name').textContent)
}

describe('DevicesTable', () => {
  it('lista do uso mais recente ao mais antigo e marca o atual', () => {
    renderTable()

    expect(deviceNames()).toEqual([
      'MacBook do Claudio',
      'iPhone de Claudio',
      'Mac mini do escritório',
    ])
    const current = screen.getAllByRole('row')[1]!
    expect(within(current).getByText('Este aparelho')).toBeDefined()
    expect(within(current).getByText(/em uso agora/)).toBeDefined()
    expect(screen.getByText(/celular · usado há 2 horas/)).toBeDefined()
    expect(screen.getByText(/computador · usado há 12 dias/)).toBeDefined()
  })

  it('ordem "antigos" inverte; o cabeçalho troca a ordem', () => {
    const { onSortChange } = renderTable('antigos')

    expect(deviceNames()[0]).toBe('Mac mini do escritório')
    const header = screen.getByRole('columnheader', { name: /Último uso/ })
    expect(header.getAttribute('aria-sort')).toBe('ascending')

    fireEvent.click(
      screen.getByRole('button', { name: 'Ordenar por último uso' }),
    )
    expect(onSortChange).toHaveBeenCalledWith('recentes')
  })

  it('o atual tem "Sair"; os outros, "Desconectar"; todos renomeiam', () => {
    const { onRevoke, onSignOut, onRename } = renderTable()

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(onSignOut).toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('button', { name: 'Desconectar iPhone de Claudio' }),
    )
    expect(onRevoke).toHaveBeenCalledWith(sessions[2])

    fireEvent.click(
      screen.getByRole('button', { name: 'Renomear MacBook do Claudio' }),
    )
    expect(onRename).toHaveBeenCalledWith(sessions[1])
    expect(
      screen.queryByRole('button', { name: 'Desconectar MacBook do Claudio' }),
    ).toBeNull()
  })

  it('cada linha segue a sessão (id), não a posição: sair uma sessão não troca as outras de linha', () => {
    let setList: (list: DeviceSession[]) => void = () => undefined
    function Harness() {
      const [list, set] = useState(sessions)
      setList = set
      return (
        <DevicesTable
          sessions={list}
          sort="recentes"
          onSortChange={vi.fn()}
          onRename={vi.fn()}
          onRevoke={vi.fn()}
          onSignOut={vi.fn()}
        />
      )
    }
    renderWithProviders(<Harness />)
    const before = screen.getByText('iPhone de Claudio').closest('tr')

    act(() => setList(sessions.filter((session) => session.id !== 'old')))

    expect(screen.getByText('iPhone de Claudio').closest('tr')).toBe(before)
  })
})
