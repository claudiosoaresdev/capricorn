import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import type { PlanView } from '@/lib/api/types'
import { resumeTask, retryTask } from '@/services/plans.service'
import { apiError } from '@/testing/api-error'
import {
  at,
  juno,
  planTask,
  planView,
  subtask,
  vex,
  withTasks,
} from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { PlanStatusBox } from './plan-status-box'

vi.mock('@/services/plans.service', () => ({
  resumeTask: vi.fn(),
  retryTask: vi.fn(),
}))
vi.mock('@/hooks/use-company-permissions', () => ({
  useCompanyPermissions: vi.fn(),
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const permissions = vi.mocked(useCompanyPermissions)

function renderBox(plan: PlanView) {
  return renderWithProviders(
    <PlanStatusBox
      plan={plan}
      companyId="c1"
      projectId="p1"
      membership={null}
    />,
  )
}

const started = { startedAt: at(18, 22) }
const approval = {
  id: 'ap1',
  summary: 'Vex pediu para rodar pnpm add @orama/stemmers',
  expiredAt: at(18, 41),
}

describe('PlanStatusBox', () => {
  beforeEach(() => {
    vi.mocked(resumeTask).mockReset()
    vi.mocked(retryTask).mockReset()
    toast.error.mockReset()
    permissions.mockReturnValue(null)
  })

  it('rascunho: nada', () => {
    const { container } = renderBox(planView())
    expect(container.textContent).toBe('')
  })

  it('rodando: "O plano começou · {hora}"', () => {
    renderBox(planView({ status: 'running', ...started }))
    expect(screen.getByText('O plano começou · 18h22')).toBeDefined()
  })

  it('rodando: quantos trabalham e quantos esperam, com a regra do runner', () => {
    const a = renderBox(
      planView({ status: 'running', ...started, working: 3, queued: 1 }),
    )
    expect(
      screen.getByText(
        '3 agentes trabalhando · 1 na fila · o runner roda até 3 por vez, 1 por agente',
      ),
    ).toBeDefined()
    a.unmount()
    const b = renderBox(planView({ status: 'running', ...started, working: 1 }))
    expect(
      screen.getByText(
        '1 agente trabalhando · o runner roda até 3 por vez, 1 por agente',
      ),
    ).toBeDefined()
    b.unmount()
    renderBox(planView({ status: 'paused', ...started, working: 1 }))
    expect(screen.queryByText(/o runner roda até/)).toBeNull()
  })

  it('pausado sem aprovação: textos do Paper e Retomar chama resume', async () => {
    vi.mocked(resumeTask).mockResolvedValue(planView())
    renderBox(
      withTasks(planView({ status: 'paused', ...started }), {
        2: { status: 'paused_no_approval', pausedApproval: approval },
      }),
    )
    const box = within(
      screen.getByRole('region', {
        name: 'Ninguém liberou o comando do Vex em 24 h',
      }),
    )
    expect(box.getByText('Pausado · Sem aprovação')).toBeDefined()
    expect(box.getByText('Tarefa 2 · Busca em português')).toBeDefined()
    expect(box.getByText('expirou 18h41')).toBeDefined()
    expect(
      box.getByText('O plano depende deste passo, então ele parou aqui.'),
    ).toBeDefined()
    expect(
      box.getByText('Vex pediu para rodar pnpm add @orama/stemmers'),
    ).toBeDefined()
    expect(
      box.getByRole('link', { name: 'Falar com Vex' }).getAttribute('href'),
    ).toBe('/projects/p1/agents/vex')
    fireEvent.click(
      box.getByRole('button', { name: 'Retomar e pedir de novo' }),
    )
    await waitFor(() =>
      expect(resumeTask).toHaveBeenCalledWith('c1', 'p1', {
        planId: 'pl1',
        taskId: 't2',
      }),
    )
  })

  it('subtarefa pausada: Retomar manda a tarefa de cima; 409 vira toast', async () => {
    vi.mocked(resumeTask).mockRejectedValue(apiError(409, 'task_not_paused'))
    renderBox(
      withTasks(planView({ status: 'paused', ...started }), {
        1: {
          status: 'working',
          subtasks: [
            subtask({
              status: 'paused_no_approval',
              pausedApproval: approval,
              assignee: null,
            }),
          ],
        },
      }),
    )
    expect(
      screen.getByRole('region', {
        name: 'Ninguém liberou o comando do agente em 24 h',
      }),
    ).toBeDefined()
    expect(screen.queryByRole('link')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Retomar e pedir de novo' }),
    )
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Esta tarefa não está pausada.'),
    )
    expect(resumeTask).toHaveBeenCalledWith('c1', 'p1', {
      planId: 'pl1',
      taskId: 't1',
    })
  })

  it('falhou: tentativas, o motivo da API, Tentar de novo e Ver a execução', async () => {
    vi.mocked(retryTask).mockResolvedValue(planView())
    renderBox(
      withTasks(planView({ status: 'failed', ...started }), {
        2: {
          status: 'failed',
          attempts: 2,
          failureReason: 'Busca em português falhou depois de 3 reprovas',
        },
      }),
    )
    const box = within(
      screen.getByRole('region', { name: 'Busca em português falhou' }),
    )
    expect(box.getByText('Falhou')).toBeDefined()
    expect(box.getByText('Tarefa 2 · Busca em português')).toBeDefined()
    expect(box.getByText('2 tentativas')).toBeDefined()
    expect(
      box.getByText('Busca em português falhou depois de 3 reprovas'),
    ).toBeDefined()
    expect(
      box.getByRole('link', { name: 'Ver a execução' }).getAttribute('href'),
    ).toBe(`/projects/p1/agents/${vex.id}`)
    fireEvent.click(box.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() =>
      expect(retryTask).toHaveBeenCalledWith('c1', 'p1', {
        planId: 'pl1',
        taskId: 't2',
      }),
    )
  })

  it('subtarefa falhou (mãe trabalhando): tenta a subtarefa; erro vira toast', async () => {
    vi.mocked(retryTask).mockRejectedValue(apiError(409, 'agent_gone'))
    renderBox(
      withTasks(planView({ status: 'failed', ...started }), {
        1: {
          status: 'working',
          subtasks: [
            subtask({ status: 'done' }),
            subtask({
              id: 'st2',
              title: 'Guia de instalação 2',
              status: 'failed',
              attempts: 1,
              failureReason: null,
              assignee: null,
            }),
          ],
        },
      }),
    )
    const box = within(
      screen.getByRole('region', { name: 'Guia de instalação 2 falhou' }),
    )
    expect(box.getByText('1 tentativa')).toBeDefined()
    expect(box.queryByRole('link')).toBeNull()
    fireEvent.click(box.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'O agente não está mais no squad.',
      ),
    )
    expect(retryTask).toHaveBeenCalledWith('c1', 'p1', {
      planId: 'pl1',
      taskId: 'st2',
    })
  })

  it('sem crédito: um aviso por squad; Aumentar limite só para quem muda', () => {
    permissions.mockReturnValue({ editLimits: true } as never)
    const plan = withTasks(planView({ status: 'no_credit', ...started }), {
      1: {
        status: 'working',
        subtasks: [subtask({ status: 'paused_no_credit', assignee: juno })],
      },
      2: { status: 'paused_no_credit' },
      3: { status: 'paused_no_credit', squad: null },
    })
    const { unmount } = renderBox(plan)
    const busca = within(
      screen.getByRole('region', {
        name: 'Squad Busca chegou a 100% do limite',
      }),
    )
    expect(busca.getByText('Sem crédito')).toBeDefined()
    expect(busca.getByText('Squad Busca · limite do mês')).toBeDefined()
    expect(
      busca.getByText(
        'Vex e o resto do squad pausaram. As outras tarefas seguem com o crédito dos squads delas. Só Dono ou Admin mudam o limite.',
      ),
    ).toBeDefined()
    expect(
      busca.getByRole('link', { name: 'Aumentar limite' }).getAttribute('href'),
    ).toBe('/limits')
    expect(
      busca
        .getByRole('link', { name: 'Ver gastos do squad' })
        .getAttribute('href'),
    ).toBe('/limits')
    expect(screen.getByText(/^Juno e o resto do squad pausaram/)).toBeDefined()
    expect(screen.getAllByRole('region')).toHaveLength(2)
    unmount()

    permissions.mockReturnValue(null)
    renderBox(
      withTasks(planView({ status: 'no_credit', ...started }), {
        2: { status: 'paused_no_credit', leader: null },
      }),
    )
    expect(screen.queryByRole('link', { name: 'Aumentar limite' })).toBeNull()
    expect(
      screen.getByText(/^Squad Busca e o resto do squad pausaram/),
    ).toBeDefined()
  })

  it('cancelado: as linhas e o cartão do Paper (Task 17), sem passos', () => {
    const plan = withTasks(
      planView({ status: 'cancelled', ...started, finishedAt: at(18, 40) }),
      {
        1: { status: 'done' },
        2: { status: 'failed', pausedApproval: approval },
      },
    )
    renderBox(plan)
    expect(screen.getByText('O plano começou · 18h22')).toBeDefined()
    expect(screen.getByText('O plano foi cancelado · 18h40')).toBeDefined()
    const box = within(
      screen.getByRole('region', { name: 'O plano foi cancelado' }),
    )
    expect(box.getByText('Cancelado')).toBeDefined()
    expect(box.getByText('Plano · Central de ajuda')).toBeDefined()
    expect(box.getByText('18h40 · 1 de 5 prontos')).toBeDefined()
    expect(
      box.getByText(
        'O que já foi feito fica na branch capricorn/plan-central-de-ajuda e no feed.',
      ),
    ).toBeDefined()
    expect(
      box.getByRole('link', { name: 'Ver no feed' }).getAttribute('href'),
    ).toBe('/projects/p1/feed')
    expect(screen.getAllByRole('region')).toHaveLength(1)
  })

  it('concluído: "Plano Concluído · {hora} · Documentar escreveu a ficha" e a fonte', () => {
    renderBox(
      planView({
        status: 'completed',
        ...started,
        finishedAt: at(19, 47),
        costUsd: 3.42,
      }),
    )
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'SPAN' &&
          el.textContent ===
            'Plano Concluído · 19h47 · Documentar escreveu a ficha',
      ),
    ).toBeDefined()
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'P' &&
          el.textContent ===
            'Fonte: docs/funcionalidades/central-de-ajuda.md · 1h 25m · US$ 3,42 estimado',
      ),
    ).toBeDefined()
  })

  it('concluído sem início gravado: a duração conta da criação', () => {
    renderBox(planView({ status: 'completed', finishedAt: at(18, 34, 5) }))
    expect(screen.getByText(/14m 05s/)).toBeDefined()
  })

  it('cancelado ou concluído sem hora do fim: sem as linhas do fim', () => {
    const { container, unmount } = renderBox(planView({ status: 'cancelled' }))
    expect(container.textContent).toBe('')
    unmount()
    const done = renderBox(planView({ status: 'completed' }))
    expect(done.container.textContent).toBe('')
  })

  it('passo pausado com plano rodando ainda mostra; tarefa sem mãe pausada', () => {
    renderBox(
      withTasks(planView({ status: 'running', ...started }), {
        3: planTask({
          id: 't3',
          n: 3,
          title: 'Visual das páginas',
          status: 'paused_no_approval',
          pausedApproval: approval,
        }),
      }),
    )
    expect(screen.getByText('Tarefa 3 · Visual das páginas')).toBeDefined()
  })

  it('sem líder (Task 17): textos, Abrir Equipes no squad e Ver no feed da thread', () => {
    renderBox(
      withTasks(planView({ status: 'running', ...started }), {
        1: { status: 'done' },
        2: { status: 'done' },
        3: { status: 'waiting_leader', leader: null, threadId: 'th 3' },
      }),
    )
    const box = within(
      screen.getByRole('region', {
        name: 'Ninguém no Squad Interface pode liderar',
      }),
    )
    expect(box.getByText('Sem líder')).toBeDefined()
    expect(box.getByText('Tarefa 3 · Visual das páginas')).toBeDefined()
    expect(
      box.getByText('A tarefa 3 espera até o squad ter líder.'),
    ).toBeDefined()
    expect(
      box.getByRole('link', { name: 'Abrir Equipes' }).getAttribute('href'),
    ).toBe('/teams?squad=s-ui')
    expect(
      box.getByRole('link', { name: 'Ver no feed' }).getAttribute('href'),
    ).toBe('/projects/p1/feed?thread=th%203')
  })

  it('sem revisor (Task 17): textos; sem squad nem thread, links gerais', () => {
    renderBox(
      withTasks(planView({ status: 'running', ...started }), {
        4: { status: 'waiting_reviewer', verifier: null },
      }),
    )
    const box = within(
      screen.getByRole('region', {
        name: 'Ninguém pode verificar sem ter feito parte',
      }),
    )
    expect(box.getByText('Sem revisor')).toBeDefined()
    expect(box.getByText('Tarefa 4 · Verificar os critérios')).toBeDefined()
    expect(
      box.getByText(
        'O revisor precisa ser Especialista+ e não ter entregue nada neste plano. Hoje todo Especialista+ trabalhou numa tarefa. A verificação espera até ter alguém; Documentar espera a verificação.',
      ),
    ).toBeDefined()
    expect(
      box.getByRole('link', { name: 'Abrir Equipes' }).getAttribute('href'),
    ).toBe('/teams')
    expect(
      box.getByRole('link', { name: 'Ver no feed' }).getAttribute('href'),
    ).toBe('/projects/p1/feed')
  })

  it('sem líder num squad que sumiu: "o squad"', () => {
    renderBox(
      withTasks(planView({ status: 'running', ...started }), {
        1: { status: 'waiting_leader', leader: null, squad: null },
      }),
    )
    expect(
      screen.getByRole('region', { name: 'Ninguém no o squad pode liderar' }),
    ).toBeDefined()
  })

  it('na fila: uma linha por passo; com o agente ocupado no plano, "termina outra coisa antes"', () => {
    renderBox(
      withTasks(planView({ status: 'running', ...started }), {
        1: {
          status: 'working',
          subtasks: [
            subtask({ status: 'working', queued: true, assignee: null }),
            subtask({
              id: 'st2',
              status: 'working',
              activity: {
                agentId: 'vex',
                agentName: 'Vex',
                state: 'working',
                summary: null,
                at: at(18, 30),
              },
            }),
          ],
        },
        2: { status: 'working', queued: true },
      }),
    )
    expect(
      screen.getByText('Tarefa 2 na fila · Vex termina outra coisa antes'),
    ).toBeDefined()
    expect(
      screen.getByText('Tarefa 1 na fila · agente entra assim que puder'),
    ).toBeDefined()
    expect(screen.queryByText(/o runner já roda/)).toBeNull()
  })

  it('plano terminado não mostra fila nem sem líder', () => {
    renderBox(
      withTasks(
        planView({ status: 'cancelled', ...started, finishedAt: at(18, 40) }),
        {
          1: { status: 'working', queued: true },
          3: { status: 'waiting_leader' },
        },
      ),
    )
    expect(screen.queryByText(/na fila/)).toBeNull()
    expect(screen.queryByText('Sem líder')).toBeNull()
  })
})
