import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PlanView } from '@/lib/api/types'
import { cancelPlan } from '@/services/plans.service'
import { apiError } from '@/testing/api-error'
import {
  at,
  juno,
  pip,
  planView,
  subtask,
  withTasks,
} from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { PlanPanel } from './plan-panel'

vi.mock('@/services/plans.service', () => ({ cancelPlan: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

function renderPanel(selected: PlanView, plans: PlanView[] = [selected]) {
  const onSelect = vi.fn()
  renderWithProviders(
    <PlanPanel
      plans={plans}
      selected={selected}
      onSelect={onSelect}
      companyId="c1"
      projectId="p1"
    />,
  )
  return { onSelect }
}

/** O status e o detalhe do cabeçalho, juntos. */
const header = () =>
  screen
    .getByRole('heading', { level: 2 })
    .nextElementSibling?.textContent?.replace(/\s+/g, ' ')

const started = { startedAt: at(18, 22) }

describe('PlanPanel', () => {
  beforeEach(() => {
    vi.mocked(cancelPlan).mockReset()
    toast.error.mockReset()
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(at(18, 36, 8)) })
  })
  afterEach(() => vi.useRealTimers())

  it('a área que rola é o bloco de contenção dos textos sr-only, que não esticam a página', () => {
    renderPanel(planView())
    const scroller = screen.getByRole('tabpanel')
    expect(scroller.className).toContain('relative')
    expect(scroller.className).toContain('overflow-y-auto')
    expect(scroller.className).toContain('overscroll-contain')
  })

  it('aguardando início: aba Plano, eyebrow, seletor, título, status, branch, resumo e o grafo', () => {
    renderPanel(planView())
    expect(screen.getByRole('tab', { name: 'Plano' })).toBeDefined()
    expect(screen.getByText('PLANOS DA DIRETORIA')).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Escolher plano' }).textContent,
    ).toBe('1 de 1')
    expect(
      screen.getByRole('heading', { level: 2, name: 'Central de ajuda' }),
    ).toBeDefined()
    expect(header()).toBe(
      'Aguardando início· 5 tarefas · 4 squads · nada rodando',
    )
    expect(screen.getByText('capricorn/plan-central-de-ajuda')).toBeDefined()
    // onde o trabalho fica no computador: a worktree do plano, com os commits na branch
    expect(
      screen.getByText('~/.capricorn/worktrees/p1/central-de-ajuda'),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Guias de primeiros passos, busca em português e o visual do site.',
      ),
    ).toBeDefined()
    expect(screen.getByText('1 · Guias de primeiros passos')).toBeDefined()
    expect(screen.getByText('5 · Documentar')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Cancelar plano' })).toBeDefined()
  })

  it('rodando: "Trabalhando · {n} agentes trabalhando · {m} na fila · {tempo}" e os cartões', () => {
    const plan = withTasks(
      planView({ status: 'running', ...started, working: 3, queued: 1 }),
      {
        1: {
          status: 'working',
          subtasks: [
            subtask({ status: 'done' }),
            subtask({ id: 'st2', assignee: pip, status: 'working' }),
            subtask({ id: 'st3', assignee: juno, status: 'working' }),
          ],
        },
        2: { status: 'distributing' },
      },
    )
    renderPanel(plan)
    expect(header()).toBe(
      'Trabalhando· 3 agentes trabalhando · 1 na fila · 14m 08s',
    )
    // a barra do plano e a da tarefa 1 (1 de 3)
    expect(
      screen.getAllByRole('progressbar', { name: 'Trabalhando' }),
    ).toHaveLength(2)
    expect(
      screen.getByRole('list', { name: 'Subtarefas da tarefa 1' }),
    ).toBeDefined()
  })

  it('rodando: 1 agente, sem fila e sem início gravado', () => {
    renderPanel(
      planView({
        status: 'running',
        createdAt: at(18, 30),
        working: 1,
      }),
    )
    expect(header()).toBe('Trabalhando· 1 agente trabalhando · 6m 08s')
  })

  it('rodando entre passos (ninguém agora, algo pronto): "{p} de {n} prontos"', () => {
    renderPanel(
      withTasks(planView({ status: 'running', ...started }), {
        1: { status: 'done' },
      }),
    )
    expect(header()).toBe('Trabalhando· 1 de 5 prontos · 14m 08s')
  })

  it('intervalo entre execuções (líder distribuindo, ninguém agora): o status real, não Começando', () => {
    renderPanel(
      withTasks(planView({ status: 'running', ...started }), {
        1: { status: 'distributing' },
      }),
    )
    expect(header()).toBe('Trabalhando· 0 de 5 prontos · 14m 08s')
    // tarefa 1 (distribuindo) e 2 (aguardando): o status real
    expect(screen.getAllByText('· líder distribui')).toHaveLength(2)
    expect(screen.queryByText(/Começando/)).toBeNull()
  })

  it('começando: "entregando as tarefas 1 e 2 aos líderes" e "vai para {líder}"', () => {
    renderPanel(planView({ status: 'running', ...started }))
    expect(header()).toBe('Começando· entregando as tarefas 1 e 2 aos líderes')
    expect(screen.getByText('· vai para Nyx')).toBeDefined()
    expect(screen.getByText('· vai para Vex')).toBeDefined()
    expect(screen.getByText('· tarefas 1 e 2')).toBeDefined()
  })

  it('sem líder e sem revisor por cima do Trabalhando', () => {
    const plan = withTasks(planView({ status: 'running', ...started }), {
      1: { status: 'done' },
      2: { status: 'done' },
      3: { status: 'waiting_leader', leader: null },
    })
    const { unmount } = renderWithProviders(
      <PlanPanel
        plans={[plan]}
        selected={plan}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe(
      'Sem líder· tarefa 3 esperando líder · 2 de 5 prontos',
    )
    unmount()
    renderPanel(
      withTasks(plan, {
        3: { status: 'done' },
        4: { status: 'waiting_reviewer', verifier: null },
      }),
    )
    expect(header()).toBe(
      'Sem revisor· tarefa 4 esperando revisor · 3 de 5 prontos',
    )
  })

  it('pausado, falhou e sem crédito', () => {
    const approval = { id: 'a', summary: 's', expiredAt: at(18, 41) }
    const paused = withTasks(planView({ status: 'paused', ...started }), {
      1: { status: 'done' },
      2: { status: 'paused_no_approval', pausedApproval: approval },
    })
    const a = renderWithProviders(
      <PlanPanel
        plans={[paused]}
        selected={paused}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Pausado· 1 passo sem aprovação · 1 de 5 prontos')
    a.unmount()

    const failed = withTasks(planView({ status: 'failed', ...started }), {
      1: { status: 'done' },
      2: { status: 'failed' },
    })
    const b = renderWithProviders(
      <PlanPanel
        plans={[failed]}
        selected={failed}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Falhou· tarefa 2 falhou · 1 de 5 prontos')
    b.unmount()

    const childFailed = withTasks(planView({ status: 'failed', ...started }), {
      3: { status: 'working', subtasks: [subtask({ status: 'failed' })] },
    })
    const c = renderWithProviders(
      <PlanPanel
        plans={[childFailed]}
        selected={childFailed}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Falhou· tarefa 3 falhou · 0 de 5 prontos')
    c.unmount()

    const noCredit = withTasks(planView({ status: 'no_credit', ...started }), {
      1: { status: 'done' },
      2: {
        status: 'working',
        subtasks: [subtask({ status: 'paused_no_credit' })],
      },
    })
    const d = renderWithProviders(
      <PlanPanel
        plans={[noCredit]}
        selected={noCredit}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Sem crédito· Squad Busca no limite · 1 de 5 prontos')
    d.unmount()

    // estados sem a tarefa que explica (a API mudou entre as consultas)
    const odd = planView({ status: 'failed', ...started })
    const e = renderWithProviders(
      <PlanPanel
        plans={[odd]}
        selected={odd}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Falhou· tarefa falhou · 0 de 5 prontos')
    e.unmount()
    renderPanel(planView({ status: 'no_credit', ...started }))
    expect(header()).toBe('Sem crédito· no limite · 0 de 5 prontos')
  })

  it('concluído: sem rodapé, duração e custo', () => {
    const plan = planView({
      status: 'completed',
      ...started,
      finishedAt: at(19, 47),
      costUsd: 3.42,
      tasks: planView().tasks.map((task) => ({ ...task, status: 'done' })),
    })
    renderPanel(plan)
    expect(header()).toBe('Concluído· 5 de 5 prontos · 1h 25m · US$ 3,42')
    expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()
  })

  it('concluído sem horas gravadas: conta da criação até agora', () => {
    renderPanel(planView({ status: 'completed' }))
    expect(header()).toBe('Concluído· 0 de 5 prontos · 16m 08s · US$ 0,00')
  })

  it('cancelado: muted, a hora e sem rodapé', () => {
    const plan = withTasks(
      planView({ status: 'cancelled', ...started, finishedAt: at(18, 40) }),
      { 1: { status: 'done' } },
    )
    const { unmount } = renderWithProviders(
      <PlanPanel
        plans={[plan]}
        selected={plan}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    expect(header()).toBe('Cancelado· 1 de 5 prontos · cancelado às 18h40')
    expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()
    unmount()
    renderPanel(planView({ status: 'cancelled', tasks: [], summary: '' }))
    expect(screen.queryByText(/Guias de primeiros passos, busca/)).toBeNull()
    expect(header()).toBe('Cancelado· 0 de 0 prontos · cancelado às 18h36')
  })

  it('seletor "{i} de {n} ▾" troca o plano', async () => {
    const other = planView({ id: 'pl0', title: 'Busca nova' })
    const { onSelect } = renderPanel(planView(), [other, planView()])
    const trigger = screen.getByRole('button', { name: 'Escolher plano' })
    expect(trigger.textContent).toBe('2 de 2')
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(
      await screen.findByRole('menuitemradio', { name: 'Busca nova' }),
    )
    expect(onSelect).toHaveBeenCalledWith('pl0')
  })

  it('Cancelar plano: confirmação com os textos da Task 17 e o cancel', async () => {
    vi.mocked(cancelPlan).mockResolvedValue(planView({ status: 'cancelled' }))
    const plan = withTasks(planView({ status: 'running', ...started }), {
      1: {
        status: 'working',
        subtasks: [
          subtask({ status: 'done' }),
          subtask({ id: 'x', status: 'working' }),
        ],
      },
      2: { status: 'working' },
    })
    renderPanel(plan)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar plano' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText('Cancelar o plano Central de ajuda?')).toBeDefined()
    expect(
      dialog.getByText(
        'As 3 execuções em andamento param agora. As tarefas que faltam não começam e Documentar não roda. Não dá para desfazer.',
      ),
    ).toBeDefined()
    expect(dialog.getByText('O QUE FICA')).toBeDefined()
    expect(
      dialog.getByText('O que já foi feito fica na branch e no feed.'),
    ).toBeDefined()
    expect(
      dialog.getByText('capricorn/plan-central-de-ajuda · 0 de 5 prontos'),
    ).toBeDefined()
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar plano' }))
    await waitFor(() =>
      expect(cancelPlan).toHaveBeenCalledWith('c1', 'p1', 'pl1'),
    )
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('Voltar fecha; 409 plan_finished fecha e vira toast; texto de uma ou nenhuma execução', async () => {
    vi.mocked(cancelPlan).mockRejectedValue(apiError(409, 'plan_finished'))
    const { unmount } = renderWithProviders(
      <PlanPanel
        plans={[planView()]}
        selected={planView()}
        onSelect={vi.fn()}
        companyId="c1"
        projectId="p1"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar plano' }))
    let dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText(/^Nada está rodando agora\./)).toBeDefined()
    fireEvent.click(dialog.getByRole('button', { name: 'Voltar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar plano' }))
    dialog = within(await screen.findByRole('alertdialog'))
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar plano' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Este plano já terminou.'),
    )
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    unmount()

    renderPanel(
      withTasks(planView({ status: 'running', ...started }), {
        1: { status: 'reviewing' },
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar plano' }))
    dialog = within(await screen.findByRole('alertdialog'))
    expect(
      dialog.getByText(/^A execução em andamento para agora\./),
    ).toBeDefined()
  })

  it('cancelando: o diálogo fica aberto e o botão mostra Cancelando…', async () => {
    let finish: (plan: PlanView) => void = () => {}
    vi.mocked(cancelPlan).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    renderPanel(planView())
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar plano' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar plano' }))
    expect(
      await dialog.findByRole('button', { name: 'Cancelando…' }),
    ).toBeDefined()
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeDefined()
    finish(planView({ status: 'cancelled' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('o grafo é uma lista de etapas, com as tarefas de cada uma', () => {
    renderPanel(planView())
    const graph = screen.getByRole('list', { name: 'Tarefas do plano' })
    const stages = within(graph)
      .getAllByRole('listitem')
      .filter((item) => item.getAttribute('aria-label')?.startsWith('Etapa'))
    expect(stages.map((stage) => stage.getAttribute('aria-label'))).toEqual([
      'Etapa 1',
      'Etapa 2',
      'Etapa 3',
      'Etapa 4',
    ])
    expect(within(stages[0]!).getByText('1 · Guias de primeiros passos'))
    expect(within(stages[1]!).getByText('após 1, 2')).toBeDefined()
  })
})
