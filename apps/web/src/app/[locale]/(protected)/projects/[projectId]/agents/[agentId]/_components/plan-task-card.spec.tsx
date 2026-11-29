import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { PlanTask, PlanTaskActivity } from '@/lib/api/types'
import {
  at,
  capriAgent,
  helpCenterTasks,
  juno,
  nyx,
  pip,
  planTask,
  subtask,
  vex,
} from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { PlanTaskCard } from './plan-task-card'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

const [guias, , visual, verify, documentar] = helpCenterTasks()

const renderCard = (
  task: PlanTask,
  starting = false,
  busy: ReadonlySet<string> = new Set(),
) =>
  renderWithProviders(
    <PlanTaskCard task={task} starting={starting} busyAgents={busy} />,
  )

const doing = (
  agentName: string,
  summary: string | null,
  state: PlanTaskActivity['state'] = 'working',
): PlanTaskActivity => ({
  agentId: agentName.toLowerCase(),
  agentName,
  state,
  summary,
  at: at(18, 30),
})

/** A linha de status do cartão (rótulo + detalhe). */
const statusLine = () =>
  document.body.querySelector('p')?.textContent?.replace(/\s+/g, ' ')

describe('PlanTaskCard', () => {
  it('aguardando: líder com rosto e rank, squad e "líder distribui"', () => {
    renderCard(guias!)
    expect(screen.getByText('1 · Guias de primeiros passos')).toBeDefined()
    expect(screen.getByText('Nyx')).toBeDefined()
    expect(screen.getByText('Elite')).toBeDefined()
    expect(screen.getByText('Squad Docs')).toBeDefined()
    expect(statusLine()).toBe('Aguardando· líder distribui')
  })

  it('esperando as dependências: "tarefas 1 e 2" / "tarefa 3"', () => {
    renderCard(visual!)
    expect(statusLine()).toBe('Esperando· tarefas 1 e 2')
  })

  it('Verificar: o revisor e "revisor" no lugar do squad', () => {
    renderCard(verify!)
    expect(screen.getByText('Rook')).toBeDefined()
    expect(screen.getByText('revisor')).toBeDefined()
    expect(statusLine()).toBe('Esperando· tarefa 3')
  })

  it('Documentar: cartão compacto com a Capri; concluído e cancelado', () => {
    const { unmount } = renderCard(documentar!)
    expect(screen.getByText('5 · Documentar')).toBeDefined()
    expect(screen.getByText('Capri')).toBeDefined()
    unmount()
    const done = renderCard({ ...documentar!, status: 'done', assignee: null })
    expect(screen.getByText('Capri')).toBeDefined()
    done.unmount()
    renderCard({ ...documentar!, status: 'cancelled', assignee: capriAgent })
    expect(screen.getByText('não roda')).toBeDefined()
  })

  it('trabalhando: barra "k de m" e as subtarefas Concluído / Trabalhando / Na fila', () => {
    renderCard(
      planTask({
        status: 'working',
        subtasks: [
          subtask(),
          subtask({
            id: 'st2',
            title: 'Primeiro projeto em 5 minutos',
            assignee: pip,
            status: 'working',
          }),
          subtask({
            id: 'st3',
            title: 'Convidar o time · Conectar o GitHub',
            assignee: nyx,
            status: 'working',
            queued: true,
          }),
        ],
      }),
    )
    expect(statusLine()).toBe('Trabalhando· 1 de 3')
    expect(
      screen.getByRole('progressbar', { name: 'Trabalhando' }),
    ).toBeDefined()
    const list = within(
      screen.getByRole('list', { name: 'Subtarefas da tarefa 1' }),
    )
    const rows = list.getAllByRole('listitem')
    expect(within(rows[0]!).getByText('Juno')).toBeDefined()
    expect(within(rows[0]!).getByText('Guia de instalação')).toBeDefined()
    expect(within(rows[0]!).getByText('Concluído')).toBeDefined()
    expect(within(rows[1]!).getByText('Trabalhando')).toBeDefined()
    expect(within(rows[2]!).getByText('Na fila')).toBeDefined()
  })

  it('subtarefas: os outros estados e sem agente', () => {
    const statuses: PlanTask['status'][] = [
      'pending',
      'paused_no_approval',
      'paused_no_credit',
      'failed',
      'cancelled',
    ]
    renderCard(
      planTask({
        status: 'reviewing',
        subtasks: statuses.map((status, i) =>
          subtask({ id: `s${i}`, status, assignee: i === 0 ? null : juno }),
        ),
      }),
    )
    const rows = screen.getAllByRole('listitem')
    const labels = ['Na fila', 'Pausado', 'Sem crédito', 'Falhou', 'Cancelado']
    rows.forEach((row, i) =>
      expect(within(row).getByText(labels[i]!)).toBeDefined(),
    )
    expect(within(rows[0]!).queryByText('Juno')).toBeNull()
  })

  it('distribuindo sem subtarefas: "líder distribui"; trabalhando sem subtarefas: só o status', () => {
    const { unmount } = renderCard(planTask({ status: 'distributing' }))
    expect(statusLine()).toBe('Trabalhando· líder distribui')
    expect(screen.queryByRole('progressbar')).toBeNull()
    unmount()
    renderCard(planTask({ status: 'working', leader: null, assignee: juno }))
    expect(statusLine()).toBe('Trabalhando')
    expect(screen.getByText('Juno')).toBeDefined()
  })

  it('na fila: só "Na fila" (sem dizer por quê), sem barra', () => {
    const a = renderCard(planTask({ status: 'working', queued: true }))
    expect(statusLine()).toBe('Na fila')
    expect(screen.queryByRole('progressbar')).toBeNull()
    a.unmount()
    // sem agente conhecido
    renderCard(
      planTask({ status: 'working', queued: true, leader: null }),
      false,
      new Set(['nyx']),
    )
    expect(statusLine()).toBe('Na fila')
  })

  it('na fila com o agente ocupado em outra tarefa: "{agente} termina outra coisa antes"', () => {
    const a = renderCard(
      planTask({
        status: 'working',
        queued: true,
        activity: doing('Nyx', null, 'queued'),
      }),
      false,
      new Set(['nyx']),
    )
    expect(statusLine()).toBe('Na fila· Nyx termina outra coisa antes')
    a.unmount()
    // sem a atividade: o agente da tarefa
    renderCard(
      planTask({ status: 'working', queued: true }),
      false,
      new Set(['nyx']),
    )
    expect(statusLine()).toBe('Na fila· Nyx termina outra coisa antes')
  })

  it('sem líder: rosto tracejado, "sem líder" e Abrir Equipes', () => {
    renderCard(planTask({ status: 'waiting_leader', leader: null }))
    expect(screen.getByText('sem líder')).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: '· Abrir Equipes →' })
        .getAttribute('href'),
    ).toBe('/teams')
    expect(statusLine()).toBe('Sem líder· Abrir Equipes →')
  })

  it('sem revisor', () => {
    renderCard({ ...verify!, status: 'waiting_reviewer', verifier: null })
    expect(screen.getByText('sem revisor')).toBeDefined()
    expect(statusLine()).toBe('Sem revisor· Abrir Equipes →')
  })

  it('pausado, sem crédito e falhou', () => {
    const a = renderCard(planTask({ status: 'paused_no_approval' }))
    expect(statusLine()).toBe('Pausado· Sem aprovação')
    a.unmount()
    const b = renderCard(planTask({ status: 'paused_no_credit' }))
    expect(statusLine()).toBe('Sem crédito· 100% do limite')
    b.unmount()
    renderCard(planTask({ status: 'failed', attempts: 2 }))
    expect(statusLine()).toBe('Falhou· 2 tentativas')
  })

  it('concluído com e sem subtarefas', () => {
    const a = renderCard(
      planTask({ status: 'done', subtasks: [subtask(), subtask({ id: 'x' })] }),
    )
    expect(statusLine()).toBe('Concluído· 2 de 2')
    a.unmount()
    renderCard(planTask({ status: 'done' }))
    expect(statusLine()).toBe('Concluído')
  })

  it('cancelado: "parou em k de m" ou "não começou"; sem squad', () => {
    const a = renderCard(
      planTask({
        status: 'cancelled',
        subtasks: [subtask(), subtask({ id: 'x', status: 'cancelled' })],
      }),
    )
    expect(statusLine()).toBe('Cancelado· parou em 1 de 2')
    a.unmount()
    renderCard(planTask({ status: 'cancelled', squad: null, leader: null }))
    expect(statusLine()).toBe('Cancelado· não começou')
    expect(screen.queryByText('Squad Docs')).toBeNull()
  })

  it('Documentar mostra o status em texto (não só o ícone)', () => {
    const a = renderCard(documentar!)
    expect(statusLine()).toBe('Esperando· tarefa 4')
    a.unmount()
    const b = renderCard({ ...documentar!, status: 'working' })
    expect(statusLine()).toBe('Trabalhando')
    b.unmount()
    renderCard({ ...documentar!, status: 'done' })
    expect(statusLine()).toBe('Concluído')
  })

  it('as dependências ficam em texto em qualquer estado', () => {
    const a = renderCard({ ...verify!, status: 'done' })
    expect(screen.getByText('após 3')).toBeDefined()
    a.unmount()
    const b = renderCard({ ...documentar!, status: 'cancelled' })
    expect(screen.getByText('após 4')).toBeDefined()
    b.unmount()
    renderCard(guias!)
    expect(screen.queryByText(/^após/)).toBeNull()
  })

  it('atividade agora: o que cada agente faz, acima da lista de subtarefas, com o rótulo', () => {
    renderCard(
      planTask({
        status: 'working',
        subtasks: [
          subtask({
            status: 'working',
            activity: doing('Juno', 'Rodando npm run build'),
          }),
          subtask({
            id: 'st2',
            assignee: pip,
            status: 'working',
            activity: doing('Pip', 'Lendo app/page.tsx'),
          }),
          subtask({
            id: 'st3',
            status: 'working',
            queued: true,
            activity: doing('Juno', null, 'queued'),
          }),
        ],
      }),
    )
    expect(statusLine()).toBe('Trabalhando· 0 de 3')
    expect(screen.getByText('Atividade agora')).toBeDefined()
    const activity = screen.getByRole('list', {
      name: 'Atividade agora na tarefa 1',
    })
    const subtasks = screen.getByRole('list', {
      name: 'Subtarefas da tarefa 1',
    })
    // a atividade vem antes da lista de subtarefas
    expect(
      activity.compareDocumentPosition(subtasks) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const rows = within(activity)
      .getAllByRole('listitem')
      .map((row) => row.textContent)
    expect(rows).toEqual([
      'Juno · Rodando npm run build',
      'Pip · Lendo app/page.tsx',
      'Juno · na fila',
    ])
  })

  it('trabalhando sem subtarefas: "{k} agente" e a atividade do líder', () => {
    renderCard(
      planTask({
        n: 2,
        status: 'working',
        leader: vex,
        activity: doing('Vex', 'Escrevendo src/busca.ts'),
      }),
    )
    expect(statusLine()).toBe('Trabalhando· 1 agente')
    expect(screen.getByText('src/busca.ts')).toBeDefined()
  })

  it('trabalhando sem ferramenta ainda: "{agente} · trabalhando"', () => {
    renderCard(planTask({ status: 'working', activity: doing('Nyx', null) }))
    expect(
      screen.getByRole('list', { name: 'Atividade agora na tarefa 1' })
        .textContent,
    ).toBe('Nyx · trabalhando')
  })

  it('começando: "Começando · vai para {líder}" (sem líder, só o rótulo)', () => {
    const a = renderCard(guias!, true)
    expect(statusLine()).toBe('Começando· vai para Nyx')
    a.unmount()
    renderCard(planTask({ leader: null }), true)
    expect(statusLine()).toBe('Começando')
  })
})
