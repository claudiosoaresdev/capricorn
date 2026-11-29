import { describe, expect, it } from 'vitest'

import {
  ALREADY_COMPLETED,
  type Completion,
  COMPLETION_SENT,
  createCompleteTaskTool,
} from './complete-task.tool.js'

const recording = () => {
  const seen: Completion[] = []
  return { seen, tool: createCompleteTaskTool((c) => seen.push(c)) }
}

describe('createCompleteTaskTool', () => {
  it('describes the tool with the flat input', () => {
    const { tool } = recording()
    expect(tool.description).toContain('rework')
    expect(Object.keys(tool.inputSchema.shape)).toEqual(['outcome', 'note'])
  })

  it('done goes to onComplete and returns Registrado.', async () => {
    const { seen, tool } = recording()
    expect(await tool.execute({ outcome: 'done', note: '' })).toBe(
      COMPLETION_SENT,
    )
    expect(COMPLETION_SENT).toBe('Registrado.')
    expect(seen).toEqual([{ outcome: 'done', note: '' }])
  })

  it('only once per run', async () => {
    const { seen, tool } = recording()
    await tool.execute({ outcome: 'rework', note: 'Falta o plano anual' })
    expect(await tool.execute({ outcome: 'done', note: '' })).toBe(
      ALREADY_COMPLETED,
    )
    expect(ALREADY_COMPLETED).toBe('Você já concluiu esta etapa.')
    expect(seen).toEqual([{ outcome: 'rework', note: 'Falta o plano anual' }])
  })

  it('rework without a note is refused, emits nothing and can be retried', async () => {
    const { seen, tool } = recording()
    expect(await tool.execute({ outcome: 'rework', note: '  ' })).toBe(
      'Conclusão não registrada: note: rework precisa dizer o que falta',
    )
    const badOutcome = await tool.execute({
      outcome: 'maybe' as never,
      note: '',
    })
    expect(badOutcome).toMatch(/^Conclusão não registrada: outcome: /)
    expect(seen).toEqual([])
    expect(await tool.execute({ outcome: 'done', note: '' })).toBe(
      COMPLETION_SENT,
    )
  })
})
