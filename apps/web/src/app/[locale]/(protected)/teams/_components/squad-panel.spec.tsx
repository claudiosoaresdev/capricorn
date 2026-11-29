import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/testing/providers'
import { spendingSquad } from '@/testing/spending-fixtures'
import {
  agentCard,
  docsSquad,
  leaderlessSquad,
  marketingTeam,
  teamSquad,
} from '@/testing/team-fixtures'

import { SquadPanel } from './squad-panel'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

type Props = Parameters<typeof SquadPanel>[0]

function renderPanel(over: Partial<Props> = {}) {
  const props: Props = {
    team: marketingTeam(),
    squad: teamSquad(),
    spending: spendingSquad({ limitUsd: 120, spentUsd: 42, state: 'ok' }),
    canManage: true,
    onClose: vi.fn(),
    onChangeLeader: vi.fn(),
    onMoveAgent: vi.fn(),
    ...over,
  }
  renderWithProviders(<SquadPanel {...props} />)
  return props
}

const indicator = (bar: HTMLElement) =>
  bar.querySelector('[data-slot=progress-indicator]') as HTMLElement

const panel = (name = 'Squad Lançamentos') =>
  screen.getByRole('complementary', { name })

describe('SquadPanel', () => {
  it('painel do squad: equipe, contagem, líder automático, membros e limite', async () => {
    const props = renderPanel()
    const aside = panel()

    expect(within(aside).getByText('Squad · Marketing')).toBeDefined()
    expect(
      within(aside).getByRole('heading', { name: 'Squad Lançamentos' }),
    ).toBeDefined()
    expect(
      within(aside).getByText(
        '4 agentes · 2 trabalhando · criado por Capri em 12/10',
      ),
    ).toBeDefined()

    const leader = within(aside).getByRole('group', { name: 'Vera' })
    expect(leader.textContent).toContain('Elite')
    expect(
      within(leader).getByText(
        'Líder automático · maior rank que pode liderar',
      ),
    ).toBeDefined()
    fireEvent.click(within(leader).getByRole('button', { name: 'Trocar' }))
    expect(props.onChangeLeader).toHaveBeenCalledWith('s1')

    const members = within(aside).getByRole('list', { name: 'Membros' })
    const rows = within(members).getAllByRole('listitem')
    // o líder não entra em MEMBROS
    expect(rows).toHaveLength(3)
    expect(
      within(rows[0]!).getByText('Redator (copy) · trabalhando'),
    ).toBeDefined()
    expect(rows[0]!.textContent).toContain('Especialista')
    expect(
      within(rows[1]!).getByText('Designer de criativos · ocioso'),
    ).toBeDefined()
    expect(
      within(rows[2]!).getByText('Estrategista de campanha · nova'),
    ).toBeDefined()

    fireEvent.pointerDown(
      within(rows[1]!).getByRole('button', { name: 'Ações de Kim' }),
      { button: 0, ctrlKey: false },
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Mover para…' }),
    )
    expect(props.onMoveAgent).toHaveBeenCalledWith('a3')

    expect(within(aside).getByText('Limite do mês')).toBeDefined()
    expect(within(aside).getByText('US$ 42 de 120')).toBeDefined()
    const bar = within(aside).getByRole('progressbar', {
      name: 'Uso do limite do Squad Lançamentos',
    })
    expect(indicator(bar).style.transform).toBe('translateX(-65%)')
    expect(
      within(aside).getByText(
        'Em 80% avisa. Em 100% as execuções do squad pausam.',
      ),
    ).toBeDefined()

    expect(
      within(aside)
        .getByRole('link', { name: 'Contratar para o squad' })
        .getAttribute('href'),
    ).toBe('/agents/hire?squad=s1')
    fireEvent.click(within(aside).getByRole('button', { name: 'Mover agente' }))
    expect(props.onMoveAgent).toHaveBeenLastCalledWith(null)

    fireEvent.click(within(aside).getByRole('button', { name: 'Fechar' }))
    expect(props.onClose).toHaveBeenCalled()
  })

  it('líder escolhido por alguém, sem limite próprio e sem outros membros', () => {
    renderPanel({
      team: { ...marketingTeam(), label: 'Tecnologia' },
      squad: docsSquad,
      spending: spendingSquad({
        id: 's3',
        limitUsd: null,
        spentUsd: 6,
        state: 'unlimited',
      }),
    })
    const aside = panel('Squad Docs')
    expect(
      within(aside).getByText(
        '1 agente · 0 trabalhando · criado por Capri em 12/10',
      ),
    ).toBeDefined()
    expect(within(aside).getByText('Líder escolhido por Ana')).toBeDefined()
    expect(
      within(aside).getByText('Nenhum outro agente no squad.'),
    ).toBeDefined()
    expect(within(aside).getByText('US$ 6')).toBeDefined()
    expect(
      within(aside).getByText('Sem limite próprio: usa o da empresa.'),
    ).toBeDefined()
    expect(within(aside).queryByRole('progressbar')).toBeNull()
  })

  it('limite estourado: barra cheia no tom de sem crédito', () => {
    renderPanel({
      spending: spendingSquad({
        limitUsd: 100,
        spentUsd: 130,
        state: 'exhausted',
      }),
    })
    const bar = screen.getByRole('progressbar')
    expect(indicator(bar).style.transform).toBe('translateX(0%)')
    expect(bar.className).toContain('bg-danger')
  })

  it('sem os dados do gasto, sem a seção do limite', () => {
    renderPanel({ spending: undefined })
    expect(screen.queryByText('Limite do mês')).toBeNull()
  })

  it('líder escolhido sem nome de quem escolheu; função sem título', () => {
    renderPanel({
      squad: teamSquad({
        leaderMode: 'manual',
        leaderSetByName: null,
        createdByName: 'Bia',
        agents: [
          agentCard({ id: 'a1', name: 'Vera', rank: 'elite' }),
          agentCard({ id: 'a7', name: 'Zed', roleTitle: null, status: 'idle' }),
        ],
      }),
    })
    expect(screen.getByText('Líder escolhido')).toBeDefined()
    expect(screen.getByText(/criado por Bia em/)).toBeDefined()
    expect(screen.getByText('ocioso')).toBeDefined()
  })

  it('líder fora da lista de agentes: rosto sorteado pelo id', () => {
    renderPanel({
      squad: teamSquad({ agents: [agentCard({ id: 'a2', name: 'Dante' })] }),
    })
    const leader = screen.getByRole('group', { name: 'Vera' })
    expect(leader.querySelector('[data-slot=avatar]')).not.toBeNull()
  })

  it('Membro: sem botões de mudar', () => {
    renderPanel({ canManage: false })
    const aside = panel()
    expect(
      within(aside).getByText('Líder automático · só Dono e Admin trocam'),
    ).toBeDefined()
    expect(within(aside).queryByRole('button', { name: 'Trocar' })).toBeNull()
    expect(within(aside).queryByRole('button', { name: /Ações de/ })).toBeNull()
    expect(
      within(aside).queryByRole('link', { name: 'Contratar para o squad' }),
    ).toBeNull()
    expect(
      within(aside).queryByRole('button', { name: 'Mover agente' }),
    ).toBeNull()
    // fechar continua
    expect(within(aside).getByRole('button', { name: 'Fechar' })).toBeDefined()
  })

  it('Membro com líder escolhido', () => {
    renderPanel({ canManage: false, squad: docsSquad })
    expect(
      screen.getByText('Líder escolhido por Ana · só Dono e Admin trocam'),
    ).toBeDefined()
  })

  it('sem líder: aviso, mover alguém para cá e contratar quem lidera', () => {
    const props = renderPanel({ squad: leaderlessSquad })
    const aside = panel('Squad Conteúdo')
    expect(within(aside).queryByRole('group', { name: 'Kim' })).toBeNull()
    const alert = within(aside).getByRole('alert')
    expect(
      within(alert).getByText('Ninguém neste squad pode liderar.'),
    ).toBeDefined()
    expect(
      within(alert).getByText(
        'A função de Kim não lidera. Tarefas novas do squad ficam esperando até ter líder.',
      ),
    ).toBeDefined()
    fireEvent.click(
      within(alert).getByRole('button', { name: 'Mover alguém para cá' }),
    )
    expect(props.onMoveAgent).toHaveBeenCalledWith(null, 's2')

    // sem líder, todos ficam em MEMBROS
    const members = within(aside).getByRole('list', { name: 'Membros' })
    expect(within(members).getAllByRole('listitem')).toHaveLength(1)

    expect(
      within(aside)
        .getByRole('link', { name: 'Contratar quem lidera' })
        .getAttribute('href'),
    ).toBe('/agents/hire?squad=s2')
    expect(
      within(aside).getByRole('button', { name: 'Mover agente' }),
    ).toBeDefined()
  })

  it('sem líder com vários ou nenhum agente; Membro não move', () => {
    renderPanel({
      canManage: false,
      squad: teamSquad({
        leader: null,
        agents: [
          agentCard({ id: 'a3', name: 'Kim' }),
          agentCard({ id: 'a4', name: 'Iara' }),
        ],
      }),
    })
    expect(
      screen.getByText(
        'As funções de Kim e Iara não lideram. Tarefas novas do squad ficam esperando até ter líder.',
      ),
    ).toBeDefined()
    expect(
      screen.queryByRole('button', { name: 'Mover alguém para cá' }),
    ).toBeNull()
  })

  it('squad vazio com líder: "0 agentes"', () => {
    renderPanel({ squad: teamSquad({ agents: [] }) })
    expect(
      screen.getByText('0 agentes · 0 trabalhando · criado por Capri em 12/10'),
    ).toBeDefined()
  })

  it('squad vazio sem líder', () => {
    renderPanel({ squad: teamSquad({ leader: null, agents: [] }) })
    expect(
      screen.getByText(
        'O squad está vazio. Tarefas novas do squad ficam esperando até ter líder.',
      ),
    ).toBeDefined()
  })
})
