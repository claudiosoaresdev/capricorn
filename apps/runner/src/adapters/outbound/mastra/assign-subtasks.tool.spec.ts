import { describe, expect, it } from 'vitest'

import type { SubtaskAssignment } from '@capricorn/agents'

import {
  ALREADY_ASSIGNED,
  createAssignSubtasksTool,
  SUBTASKS_SENT,
} from './assign-subtasks.tool.js'

const recording = (memberIds: readonly string[] = ['a1', 'a2']) => {
  const seen: SubtaskAssignment[][] = []
  return {
    seen,
    tool: createAssignSubtasksTool(memberIds, (s) => seen.push(s)),
  }
}

const subtask = (assigneeId = 'a1', title = 'Layout'): SubtaskAssignment => ({
  title,
  detail: 'Grade de três colunas',
  assigneeId,
})

describe('createAssignSubtasksTool', () => {
  it('describes the tool with the subtasks input', () => {
    const { tool } = recording()
    expect(tool.description).toContain('assign')
    expect(Object.keys(tool.inputSchema.shape)).toEqual(['subtasks'])
  })

  it('subtasks for squad members go to onSubtasks', async () => {
    const { seen, tool } = recording()
    const subtasks = [subtask('a1'), subtask('a2', 'Textos')]
    expect(await tool.execute({ subtasks })).toBe(SUBTASKS_SENT)
    expect(SUBTASKS_SENT).toBe('Subtarefas enviadas ao squad.')
    expect(seen).toEqual([subtasks])
  })

  it('an assignee outside the squad is refused citing who can, and nothing is sent', async () => {
    const { seen, tool } = recording()
    expect(
      await tool.execute({ subtasks: [subtask('a1'), subtask('x9')] }),
    ).toBe('Subtarefas não enviadas: x9 não é do squad. Pode receber: a1, a2.')
    expect(
      await tool.execute({
        subtasks: [subtask('x9'), subtask('x8'), subtask('x9')],
      }),
    ).toBe(
      'Subtarefas não enviadas: x9, x8 não são do squad. Pode receber: a1, a2.',
    )
    expect(seen).toEqual([])
    // recusada não conta: dá para tentar de novo
    expect(await tool.execute({ subtasks: [subtask('a2')] })).toBe(
      SUBTASKS_SENT,
    )
  })

  it('the second call in the same run is refused', async () => {
    const { seen, tool } = recording()
    await tool.execute({ subtasks: [subtask()] })
    expect(await tool.execute({ subtasks: [subtask()] })).toBe(ALREADY_ASSIGNED)
    expect(ALREADY_ASSIGNED).toBe('Você já distribuiu esta tarefa.')
    expect(seen).toHaveLength(1)
  })

  it('an invalid list is refused with the pt-BR messages and emits nothing', async () => {
    const { seen, tool } = recording()
    const empty = await tool.execute({ subtasks: [] })
    const nine = await tool.execute({
      subtasks: Array.from({ length: 9 }, () => subtask()),
    })
    const noTitle = await tool.execute({ subtasks: [subtask('a1', '')] })
    expect(empty).toMatch(/^Subtarefas não enviadas: subtasks: Pequeno demais/)
    expect(nine).toMatch(/^Subtarefas não enviadas: subtasks: Grande demais/)
    expect(noTitle).toMatch(
      /^Subtarefas não enviadas: subtasks\.0\.title: Pequeno demais/,
    )
    expect(seen).toEqual([])
  })
})
