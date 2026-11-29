import { describe, expect, it } from 'vitest'

import {
  juno,
  planTask,
  planView,
  subtask,
  withTasks,
} from '@/testing/plan-fixtures'

import {
  activity,
  agentOf,
  isPlanActive,
  isPlanFinished,
  layersOf,
  squadCount,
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

  it('atividade: agentes sem repetir, sem agente não conta, e os na fila', () => {
    const plan = withTasks(planView(), {
      1: {
        status: 'working',
        subtasks: [
          subtask({ status: 'working' }),
          subtask({ id: 'x', status: 'working', queued: true }),
          subtask({ id: 'y', status: 'working', assignee: null }),
        ],
      },
    })
    expect(activity(plan)).toEqual({ agents: 2, queued: 1 })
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
