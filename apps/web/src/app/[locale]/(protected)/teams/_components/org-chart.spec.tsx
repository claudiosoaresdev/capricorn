import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Team } from '@/lib/api/types'
import { renderWithProviders } from '@/testing/providers'
import {
  agentCard,
  capriCard,
  marketingTeam,
  teamSquad,
  technologyTeam,
} from '@/testing/team-fixtures'

import { OrgChart } from './org-chart'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

type Props = Parameters<typeof OrgChart>[0]

function renderChart(over: Partial<Props> = {}) {
  const props: Props = {
    capri: capriCard,
    teams: [marketingTeam(), technologyTeam()],
    selectedSquadId: 's1',
    canManage: true,
    askCapriHref: '/projects/p1/agents/capri',
    onSelectSquad: vi.fn(),
    onNewTeam: vi.fn(),
    ...over,
  }
  renderWithProviders(<OrgChart {...props} />)
  return props
}

describe('OrgChart', () => {
  it('organograma: Capri na Diretoria, um cartão por equipe com os squads', () => {
    const props = renderChart()

    const capri = screen.getByRole('group', { name: 'Capri' })
    expect(
      within(capri).getByText('Diretoria · fora das equipes'),
    ).toBeDefined()
    // selo do rank legível nos dois temas: fill-2 + texto, barras na cor do rank
    const badge = within(capri).getByText('Lenda')
    expect(badge.className).toContain('text-text')
    expect(badge.className).not.toContain('bg-text')
    expect(badge.className).not.toContain('text-on-dark')
    expect(badge.firstElementChild?.className).toContain('text-rank-lenda')

    const marketing = screen.getByRole('list', { name: 'Squads de Marketing' })
    const team = marketing.closest('[data-slot=card]') as HTMLElement
    expect(within(team).getByText('Marketing')).toBeDefined()
    // 4 em Lançamentos + 1 em Conteúdo
    expect(within(team).getByText('5')).toBeDefined()

    // o nome curto, sem "Squad"; líder com rosto e barras do rank; contagem
    const launches = within(marketing).getByRole('button', {
      name: /^Lançamentos/,
      pressed: true,
    })
    expect(launches.textContent).toContain('Elite')
    expect(launches.textContent).toContain('4')
    expect(launches.querySelector('[data-slot=avatar]')).not.toBeNull()

    const content = within(marketing).getByRole('button', {
      name: /^Conteúdo/,
      pressed: false,
    })
    expect(content.textContent).toContain('sem líder')
    expect(content.querySelector('[data-slot=avatar]')).toBeNull()
    fireEvent.click(content)
    expect(props.onSelectSquad).toHaveBeenCalledWith('s2')

    expect(
      screen.getByRole('list', { name: 'Squads de Tecnologia' }),
    ).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Nova equipe' }))
    expect(props.onNewTeam).toHaveBeenCalled()
  })

  it('squad sem líder escolhido fica em destaque de aviso', () => {
    renderChart({ selectedSquadId: 's2' })
    const content = screen.getByRole('button', {
      name: /^Conteúdo/,
      pressed: true,
    })
    expect(content.className).toContain('bg-warn-bg')
  })

  it('líder fora da lista de agentes: rosto sorteado pelo id', () => {
    renderChart({
      teams: [
        marketingTeam([
          teamSquad({ agents: [agentCard({ id: 'x', name: 'Outro' })] }),
        ]),
      ],
    })
    expect(
      screen
        .getByRole('button', { name: /^Lançamentos/ })
        .querySelector('[data-slot=avatar]'),
    ).not.toBeNull()
  })

  it('quatro equipes, sem a Capri: a quarta e "Nova equipe" na linha de baixo', () => {
    renderChart({
      capri: null,
      teams: [
        marketingTeam(),
        technologyTeam(),
        { ...technologyTeam([]), id: 't3', label: 'Produto' },
        { ...technologyTeam([]), id: 't4', label: 'Financeiro' },
      ],
    })
    expect(screen.queryByRole('group', { name: 'Capri' })).toBeNull()
    expect(
      screen.getByRole('list', { name: 'Squads de Financeiro' }),
    ).toBeDefined()
    expect(screen.getByRole('button', { name: 'Nova equipe' })).toBeDefined()
  })

  it('Membro não vê "Nova equipe"', () => {
    renderChart({ canManage: false })
    expect(screen.queryByRole('button', { name: 'Nova equipe' })).toBeNull()
  })

  it('uma equipe só: sem a linha que liga as equipes', () => {
    const teams: Team[] = [technologyTeam()]
    renderChart({ teams, canManage: false })
    expect(document.querySelector('[data-slot=org-branch]')).toBeNull()
  })

  it('vazio: só a Capri, criar a primeira equipe ou pedir à Capri', () => {
    const props = renderChart({ teams: [] })
    expect(screen.getByText('Por enquanto, só a Capri.')).toBeDefined()
    expect(
      screen.getByText(
        'Crie a primeira equipe escolhendo um setor, ou peça à Capri: ela lê o projeto e propõe equipes e squads para você aprovar.',
      ),
    ).toBeDefined()
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar primeira equipe' }),
    )
    expect(props.onNewTeam).toHaveBeenCalled()
    expect(
      screen.getByRole('link', { name: 'Pedir à Capri' }).getAttribute('href'),
    ).toBe('/projects/p1/agents/capri')
  })

  it('vazio para Membro: só "Pedir à Capri"', () => {
    renderChart({ teams: [], canManage: false })
    expect(
      screen.queryByRole('button', { name: 'Criar primeira equipe' }),
    ).toBeNull()
    expect(screen.getByRole('link', { name: 'Pedir à Capri' })).toBeDefined()
  })

  it('vazio para Membro e sem Capri: sem botões', () => {
    renderChart({
      teams: [],
      canManage: false,
      capri: null,
      askCapriHref: null,
    })
    expect(screen.getByText('Por enquanto, só a Capri.')).toBeDefined()
    expect(screen.queryByRole('group', { name: 'Capri' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Criar primeira equipe' }),
    ).toBeNull()
    expect(screen.queryByRole('link', { name: 'Pedir à Capri' })).toBeNull()
  })
})
