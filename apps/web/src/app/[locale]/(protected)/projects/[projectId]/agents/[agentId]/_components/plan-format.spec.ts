import { describe, expect, it } from 'vitest'

import {
  juno,
  planTask,
  planView,
  subtask,
  withTasks,
} from '@/testing/plan-fixtures'

import {
  activitiesOf,
  agentOf,
  busyAgents,
  isPlanActive,
  isPlanFinished,
  isPlanStarting,
  layersOf,
  squadCount,
  startingTasks,
} from './plan-format'

describe('plan-format', () => {
  it('plano terminado e plano trabalhando', () => {
    expect(isPlanFinished('completed')).toBe(true)
    expect(isPlanFinished('cancelled')).toBe(true)
    expect(isPlanFinished('replaced')).toBe(true)
    expect(isPlanFinished('failed')).toBe(false)
    expect(isPlanActive('running')).toBe(true)
    expect(isPlanActive('no_credit')).toBe(true)
    expect(isPlanActive('failed')).toBe(false)
  })

  it('squads: os das tarefas de trabalho (sem squad não conta) e a Qualidade', () => {
    const plan = withTasks(planView(), { 3: { squad: null } })
    expect(squadCount(plan)).toBe(3)
    expect(squadCount({ ...plan, tasks: plan.tasks.slice(0, 2) })).toBe(2)
  })

  it('quem faz o passo', () => {
    expect(agentOf(planTask({ leader: null, assignee: juno }))).toBe(juno)
    expect(agentOf(subtask())).toBe(juno)
  })

  it('atividade: a da tarefa e a das subtarefas, sem as nulas', () => {
    const working = {
      agentId: 'juno',
      agentName: 'Juno',
      state: 'working' as const,
      summary: 'Rodando npm run build',
      at: '2026-11-29T21:30:00.000Z',
    }
    const queued = { ...working, state: 'queued' as const, summary: null }
    const task = planTask({
      activity: working,
      subtasks: [subtask(), subtask({ id: 'x', activity: queued })],
    })
    expect(activitiesOf(task)).toEqual([working, queued])
    expect(activitiesOf(planTask())).toEqual([])
  })

  it('começando: rodando, toda tarefa esperando, ninguém com atividade', () => {
    const plan = planView({ status: 'running' })
    const working = {
      agentId: 'nyx',
      agentName: 'Nyx',
      state: 'working' as const,
      summary: null,
      at: '2026-11-29T21:30:00.000Z',
    }
    expect(isPlanStarting(plan)).toBe(true)
    expect(
      isPlanStarting(withTasks(plan, { 3: { status: 'waiting_leader' } })),
    ).toBe(true)
    expect(isPlanStarting({ ...plan, status: 'awaiting_start' })).toBe(false)
    expect(isPlanStarting({ ...plan, working: 1 })).toBe(false)
    expect(isPlanStarting({ ...plan, queued: 1 })).toBe(false)
    // nos intervalos entre execuções: o status real vale, não o Começando
    for (const status of [
      'distributing',
      'working',
      'reviewing',
      'done',
    ] as const) {
      expect(isPlanStarting(withTasks(plan, { 1: { status } }))).toBe(false)
    }
    expect(isPlanStarting(withTasks(plan, { 1: { activity: working } }))).toBe(
      false,
    )
    expect(
      isPlanStarting(
        withTasks(plan, {
          1: { subtasks: [subtask({ status: 'pending', activity: working })] },
        }),
      ),
    ).toBe(false)
  })

  it('agentes ocupados: os que trabalham agora em alguma tarefa do plano', () => {
    const working = {
      agentId: 'juno',
      agentName: 'Juno',
      state: 'working' as const,
      summary: null,
      at: '2026-11-29T21:30:00.000Z',
    }
    const plan = withTasks(planView({ status: 'running' }), {
      1: {
        subtasks: [
          subtask({ activity: working }),
          subtask({
            id: 'x',
            activity: { ...working, agentId: 'pip', state: 'queued' },
          }),
        ],
      },
    })
    expect([...busyAgents(plan)]).toEqual(['juno'])
  })

  it('tarefas que começam: as sem dependência', () => {
    expect(startingTasks(planView()).map((task) => task.n)).toEqual([1, 2])
  })

  it('camadas pela dependência mais funda; dependência desconhecida vai para o topo', () => {
    const layers = layersOf([
      planTask({ id: 'c', n: 3, dependsOn: [1, 2] }),
      planTask({ id: 'a', n: 1 }),
      planTask({ id: 'b', n: 2, dependsOn: [1] }),
      planTask({ id: 'd', n: 4, dependsOn: [9] }),
    ])
    expect(layers.map((layer) => layer.map((task) => task.id))).toEqual([
      ['a', 'd'],
      ['b'],
      ['c'],
    ])
  })
})
