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

  it('começando: rodando, ninguém trabalhando nem na fila e nada pronto', () => {
    const plan = planView({ status: 'running' })
    expect(isPlanStarting(plan)).toBe(true)
    expect(isPlanStarting({ ...plan, status: 'awaiting_start' })).toBe(false)
    expect(isPlanStarting({ ...plan, working: 1 })).toBe(false)
    expect(isPlanStarting({ ...plan, queued: 1 })).toBe(false)
    expect(isPlanStarting(withTasks(plan, { 1: { status: 'done' } }))).toBe(
      false,
    )
    expect(
      isPlanStarting(
        withTasks(plan, { 1: { status: 'working', subtasks: [subtask()] } }),
      ),
    ).toBe(false)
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
