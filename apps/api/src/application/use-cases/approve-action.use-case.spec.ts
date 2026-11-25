import { describe, expect, it } from 'vitest'

import { TaskNotFoundError } from '../../domain/errors/domain-error.js'
import {
  FakeCodeExecutor,
  FakeTaskRepository,
  fixedClock,
  RecordingNotifier,
  sequentialIds,
} from '../../testing/fakes.js'
import { ApproveAction } from './approve-action.use-case.js'
import { DelegateCodeTask } from './delegate-code-task.use-case.js'

async function setupPendingTask() {
  const executor = new FakeCodeExecutor()
  const tasks = new FakeTaskRepository()
  const notifier = new RecordingNotifier()
  const deps = { executor, tasks, notifier }
  const pending = await new DelegateCodeTask({
    ...deps,
    clock: fixedClock,
    ids: sequentialIds(),
  }).execute({ prompt: 'altere', allowedTools: ['Edit'] })
  return { ...deps, pending, useCase: new ApproveAction(deps) }
}

describe('ApproveAction', () => {
  it('executa a tarefa quando aprovada', async () => {
    const { pending, executor, useCase } = await setupPendingTask()

    const task = await useCase.execute({ taskId: pending.id, approved: true })

    expect(task.status).toBe('completed')
    expect(executor.calls).toHaveLength(1)
  })

  it('rejeita a tarefa sem executar', async () => {
    const { pending, executor, notifier, useCase } = await setupPendingTask()

    const task = await useCase.execute({ taskId: pending.id, approved: false })

    expect(task.status).toBe('rejected')
    expect(executor.calls).toHaveLength(0)
    expect(notifier.messages.at(-1)).toContain('rejeitada')
  })

  it('falha quando a tarefa não existe', async () => {
    const { useCase } = await setupPendingTask()

    await expect(
      useCase.execute({ taskId: 'nada', approved: true }),
    ).rejects.toThrow(TaskNotFoundError)
  })
})
