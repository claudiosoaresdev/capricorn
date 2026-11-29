import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { Team } from '@/lib/api/types'
import { hireDraw, strategist } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { HiredStep } from './hired-step'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
const get = vi.mocked(api.get)

const agent = { id: 'a1', name: 'Iara', squadId: 's1' }

const team = (leader: boolean): Team[] => [
  {
    id: 't1',
    sector: 'marketing',
    label: 'Marketing',
    squads: [
      {
        id: 's1',
        name: 'Squad Lançamentos',
        leader: leader ? { id: 'a9', name: 'Vera', rank: 'elite' } : null,
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: '2026-10-12T12:00:00.000Z',
        agents: [
          {
            id: 'a9',
            name: 'Vera',
            rank: 'elite',
            iconFace: 1,
            iconScheme: 'b',
            roleTitle: 'Estrategista de campanha',
            canLeadSquad: false,
            hiredAt: '2026-10-01T15:00:00.000Z',
            status: 'idle',
          },
          {
            id: 'a1',
            name: 'Iara',
            rank: 'recruit',
            iconFace: 3,
            iconScheme: 'a',
            roleTitle: 'Estrategista de campanha',
            canLeadSquad: false,
            hiredAt: '2026-10-01T15:00:00.000Z',
            status: 'idle',
          },
        ],
      },
    ],
  },
]

function renderHired() {
  renderWithProviders(
    <HiredStep
      companyId="c1"
      role={strategist}
      draw={hireDraw('Iara')}
      agent={agent}
      squadName="Squad Lançamentos"
      chatHref="/agents/a1"
      onAnother={vi.fn()}
    />,
  )
}

describe('HiredStep', () => {
  beforeEach(() => {
    get.mockReset()
  })

  it('lista o squad com o líder e a nova em destaque', async () => {
    get.mockResolvedValue({ data: { teams: team(true) } })
    renderHired()
    expect(await screen.findByText('Squad Lançamentos · 2')).toBeDefined()
    expect(screen.getByText('Estrategista de campanha · líder')).toBeDefined()
    expect(
      screen.getByText(
        'Estrategista de campanha · ganha nota depois de 10 tarefas',
      ),
    ).toBeDefined()
    expect(screen.getByText('Nova')).toBeDefined()
    expect(screen.getByText('Squad Lançamentos · líder Vera')).toBeDefined()
  })

  it('squad sem líder mostra só o nome; sem as equipes, só o aviso', async () => {
    get.mockResolvedValueOnce({ data: { teams: team(false) } })
    renderHired()
    expect(await screen.findByText('Squad Lançamentos · 2')).toBeDefined()
    expect(screen.getByText('Estrategista de campanha')).toBeDefined()
  })

  it('enquanto as equipes carregam, só o aviso de contratado', () => {
    get.mockReturnValue(new Promise(() => {}))
    renderHired()
    expect(
      screen.getByText('Iara chegou ao Squad Lançamentos como Recruta.'),
    ).toBeDefined()
    expect(screen.queryByText(/Squad Lançamentos · \d/)).toBeNull()
  })
})
