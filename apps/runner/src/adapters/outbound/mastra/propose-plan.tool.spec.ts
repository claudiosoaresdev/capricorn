import { describe, expect, it } from 'vitest'

import type { PlanProposal } from '@capricorn/agents'

import { createProposePlanTool, PLAN_SENT } from './propose-plan.tool.js'

const recording = (squadIds: readonly string[] = ['s1', 's2']) => {
  const seen: PlanProposal[] = []
  return { seen, tool: createProposePlanTool(squadIds, (p) => seen.push(p)) }
}

const plan = (overrides: Partial<PlanProposal> = {}): PlanProposal => ({
  title: 'Página de preços',
  summary: 'Uma página com os três planos.',
  estimateUsd: 4.5,
  estimateMinutes: 90,
  tasks: [
    {
      n: 1,
      title: 'Layout',
      acceptance: 'A página mostra os três planos',
      squadId: 's1',
      dependsOn: [],
    },
    {
      n: 2,
      title: 'Textos',
      acceptance: 'Cada plano tem preço e descrição',
      squadId: 's2',
      dependsOn: [1],
    },
  ],
  ...overrides,
})

describe('createProposePlanTool', () => {
  it('describes the tool with the plan input', () => {
    const { tool } = recording()
    expect(tool.description).toContain('Iniciar plano')
    expect(Object.keys(tool.inputSchema.shape)).toEqual([
      'title',
      'summary',
      'estimateUsd',
      'estimateMinutes',
      'tasks',
    ])
  })

  it('valid plan with known squads goes to onPlan and returns PLAN_SENT', async () => {
    const { seen, tool } = recording()
    expect(await tool.execute(plan())).toBe(PLAN_SENT)
    expect(PLAN_SENT).toBe(
      'Plano enviado. Ele aparece no chat como rascunho; nada roda até uma pessoa clicar em Iniciar plano.',
    )
    expect(seen).toEqual([plan()])
  })

  it('a squad outside the list is refused, citing the squads, and emits nothing', async () => {
    const { seen, tool } = recording()
    const output = await tool.execute(
      plan({
        tasks: [
          {
            n: 1,
            title: 'Layout',
            acceptance: 'ok',
            squadId: 'outro',
            dependsOn: [],
          },
        ],
      }),
    )
    expect(output).toBe(
      'Plano não enviado: a tarefa 1 usa o squad outro, que não existe. Squads: s1, s2.',
    )
    expect(seen).toEqual([])
  })

  it('no squad at all is said so', async () => {
    const { seen, tool } = recording([])
    expect(await tool.execute(plan())).toBe(
      'Plano não enviado: a tarefa 1 usa o squad s1, que não existe. Squads: nenhum.',
    )
    expect(seen).toEqual([])
  })

  it('invalid plan returns the pt-BR validation messages and emits nothing', async () => {
    const { seen, tool } = recording()
    const output = await tool.execute(
      plan({
        title: '',
        tasks: [
          {
            n: 2,
            title: 'Layout',
            acceptance: 'ok',
            squadId: 's1',
            dependsOn: [],
          },
        ],
      }),
    )
    expect(output).toMatch(/^Plano não enviado: /)
    expect(output).toContain('title: Pequeno demais')
    expect(output).toContain('tasks.0.n: A tarefa 1 precisa ter n = 1.')
    expect(output).not.toContain('plan.')
    expect(seen).toEqual([])
  })

  it('too many tasks is refused by the payload schema', async () => {
    const { seen, tool } = recording()
    const tasks = Array.from({ length: 13 }, (_, i) => ({
      n: i + 1,
      title: `T${i + 1}`,
      acceptance: 'ok',
      squadId: 's1',
      dependsOn: [],
    }))
    expect(await tool.execute(plan({ tasks }))).toMatch(
      /^Plano não enviado: tasks: /,
    )
    expect(seen).toEqual([])
  })
})
