import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PlanView } from '@/lib/api/types'
import { startPlan } from '@/services/plans.service'
import { apiError } from '@/testing/api-error'
import { at, planView, subtask, withTasks } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { PlanCard } from './plan-card'

vi.mock('@/services/plans.service', () => ({ startPlan: vi.fn() }))
const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

function renderCard(plan: PlanView, replacedAt: string | null = null) {
  const onAdjust = vi.fn()
  renderWithProviders(
    <PlanCard
      plan={plan}
      replacedAt={replacedAt}
      companyId="c1"
      projectId="p1"
      onAdjust={onAdjust}
    />,
  )
  return { onAdjust }
}

describe('PlanCard', () => {
  beforeEach(() => {
    vi.mocked(startPlan).mockReset()
    toast.error.mockReset()
  })

  it('rascunho: linhas do Paper, Iniciar, Ajustar e a estimativa', async () => {
    vi.mocked(startPlan).mockResolvedValue(planView({ status: 'running' }))
    const { onAdjust } = renderCard(planView())

    expect(screen.getByText('Plano · Central de ajuda')).toBeDefined()
    expect(screen.getByText('5 tarefas · 4 squads')).toBeDefined()
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(5)
    const first = within(rows[0]!)
    expect(first.getByText('1')).toBeDefined()
    expect(first.getByText('Guias de primeiros passos')).toBeDefined()
    expect(
      first.getByText(
        'Aceite: 4 guias, cada um com um passo testado do começo ao fim',
      ),
    ).toBeDefined()
    expect(first.getByText('Squad Docs')).toBeDefined()
    expect(first.getByText('—')).toBeDefined()
    expect(within(rows[2]!).getByText('após 1, 2')).toBeDefined()
    const verify = within(rows[3]!)
    expect(
      verify.getByText('Revisor Especialista+ que não fez nenhuma entrega'),
    ).toBeDefined()
    expect(verify.getByText('Qualidade')).toBeDefined()
    expect(verify.getByText('após 3')).toBeDefined()
    const document = within(rows[4]!)
    expect(
      document.getByText(
        'Ficha central-de-ajuda.md escrita · passo automático',
      ),
    ).toBeDefined()
    expect(document.getByText('Capri')).toBeDefined()
    expect(screen.getByText('estimativa US$ 3,80 · ~40 min')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Ajustar' }))
    expect(onAdjust).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar plano' }))
    await waitFor(() =>
      expect(startPlan).toHaveBeenCalledWith('c1', 'p1', 'pl1'),
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('Iniciar recusado (409): toast com a mensagem do código', async () => {
    vi.mocked(startPlan).mockRejectedValue(
      apiError(409, 'plan_not_awaiting_start'),
    )
    renderCard(planView())
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar plano' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Este plano já começou ou foi substituído.',
      ),
    )
  })

  it('rodando: as linhas sem os botões; sem squad vira traço', () => {
    const plan = planView({ status: 'running' })
    plan.tasks[1] = { ...plan.tasks[1]!, squad: null }
    plan.tasks[4] = { ...plan.tasks[4]!, assignee: null }
    renderCard(plan)
    // só "Cancelar plano" (abaixo de lg, sem o painel)
    expect(
      screen.getAllByRole('button').map((button) => button.textContent),
    ).toEqual(['Cancelar plano'])
    const rows = screen.getAllByRole('listitem')
    expect(within(rows[1]!).getAllByText('—')).toHaveLength(2)
    expect(within(rows[4]!).getByText('Capri')).toBeDefined()
  })

  it('substituído: recolhido, riscado, sem botões e a hora da troca', () => {
    renderCard(planView({ status: 'replaced' }), at(18, 24))
    const title = screen.getByText('Plano · Central de ajuda')
    expect(title.className).toContain('line-through')
    expect(screen.getByText('Substituído')).toBeDefined()
    expect(screen.getByText('substituído às 18h24')).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  it('substituído sem o seguinte na lista: sem a hora', () => {
    renderCard(planView({ status: 'replaced' }))
    expect(screen.queryByText(/substituído às/)).toBeNull()
  })

  it('cancelado: recolhido com o selo, o progresso e a hora', () => {
    const plan = planView({ status: 'cancelled', finishedAt: at(18, 40) })
    plan.tasks[0] = { ...plan.tasks[0]!, status: 'done' }
    renderCard(plan)
    const title = screen.getByText('Plano · Central de ajuda')
    expect(title.className).not.toContain('line-through')
    expect(screen.getByText('Cancelado')).toBeDefined()
    expect(
      screen.getByText('1 de 5 prontos · cancelado às 18h40'),
    ).toBeDefined()
  })

  it('rascunho e rodando levam "Cancelar plano" (abaixo de lg); concluído não', () => {
    const { onAdjust } = renderCard(planView())
    expect(screen.getByRole('button', { name: 'Cancelar plano' })).toBeDefined()
    expect(onAdjust).not.toHaveBeenCalled()
    cleanup()
    renderCard(planView({ status: 'completed' }))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('começando: "Começando o plano…", quem recebe as tarefas e a estimativa', () => {
    renderCard(planView({ status: 'running', startedAt: at(18, 22) }))
    const footer = within(screen.getByRole('status'))
    expect(footer.getByText('Começando o plano…')).toBeDefined()
    expect(
      footer.getByText('Nyx e Vex recebem as tarefas 1 e 2 em instantes'),
    ).toBeDefined()
    expect(footer.getByText('estimativa US$ 3,80 · ~40 min')).toBeDefined()
  })

  it('começando sem líderes: o texto genérico', () => {
    renderCard(
      withTasks(planView({ status: 'running' }), {
        1: { leader: null },
        2: { leader: null },
      }),
    )
    expect(
      screen.getByText('Os líderes recebem as tarefas em instantes'),
    ).toBeDefined()
  })

  it('rodando: a atividade de cada agente sob a tarefa', () => {
    const working = {
      agentId: 'juno',
      agentName: 'Juno',
      state: 'working' as const,
      summary: 'Rodando npm run build',
      at: at(18, 30),
    }
    renderCard(
      withTasks(planView({ status: 'running', working: 1, queued: 1 }), {
        1: {
          status: 'working',
          subtasks: [
            subtask({ status: 'working', activity: working }),
            subtask({
              id: 'st2',
              status: 'working',
              queued: true,
              activity: { ...working, state: 'queued', summary: null },
            }),
          ],
        },
      }),
    )
    expect(screen.queryByRole('status')).toBeNull()
    const lines = within(
      screen.getByRole('list', { name: 'Atividade agora na tarefa 1' }),
    )
      .getAllByRole('listitem')
      .map((row) => row.textContent)
    expect(lines).toEqual([
      'Juno · Rodando npm run build',
      'Juno · na fila · entra quando terminar o que está fazendo',
    ])
  })

  it('começando com um líder só: o verbo no singular', () => {
    renderCard(
      withTasks(planView({ status: 'running' }), {
        2: { leader: planView().tasks[0]!.leader },
      }),
    )
    expect(
      screen.getByText('Nyx recebe as tarefas 1 e 2 em instantes'),
    ).toBeDefined()
  })
})
