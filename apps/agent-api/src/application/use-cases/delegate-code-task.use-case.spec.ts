import { describe, expect, it } from 'vitest'

import {
  FakeCodeExecutor,
  FakeTaskRepository,
  fixedClock,
  RecordingNotifier,
  sequentialIds,
} from '../../testing/fakes.js'
import { DelegateCodeTask } from './delegate-code-task.use-case.js'

function setup() {
  const executor = new FakeCodeExecutor()
  const tasks = new FakeTaskRepository()
  const notifier = new RecordingNotifier()
  const useCase = new DelegateCodeTask({
    executor,
    tasks,
    notifier,
    clock: fixedClock,
    ids: sequentialIds(),
  })
  return { executor, tasks, notifier, useCase }
}

describe('DelegateCodeTask', () => {
  it('executa na hora tarefas somente de leitura', async () => {
    const { executor, notifier, useCase } = setup()

    const task = await useCase.execute({
      prompt: 'resuma o repo',
      allowedTools: ['Read'],
    })

    expect(task.status).toBe('completed')
    expect(task.output).toBe('feito')
    expect(executor.calls).toEqual([
      { prompt: 'resuma o repo', allowedTools: ['Read'] },
    ])
    expect(notifier.messages[0]).toContain('concluída')
  })

  it('segura tarefas com escrita até haver aprovação', async () => {
    const { executor, tasks, notifier, useCase } = setup()

    const task = await useCase.execute({
      prompt: 'altere o código',
      allowedTools: ['Edit', 'Bash'],
    })

    expect(task.status).toBe('pending_approval')
    expect(executor.calls).toHaveLength(0)
    expect(tasks.saved).toEqual([task])
    expect(notifier.messages[0]).toContain('aguarda aprovação')
  })

  it('marca como falha quando o executor quebra', async () => {
    const { executor, notifier, useCase } = setup()
    executor.error = new Error('claude caiu')

    const task = await useCase.execute({ prompt: 'x', allowedTools: [] })

    expect(task.status).toBe('failed')
    expect(task.output).toBe('claude caiu')
    expect(notifier.messages[0]).toContain('falhou: claude caiu')
  })

  it('aceita erros que não são Error', async () => {
    const { executor, useCase } = setup()
    executor.error = 'texto solto'

    const task = await useCase.execute({ prompt: 'x', allowedTools: [] })

    expect(task.output).toBe('texto solto')
  })
})
