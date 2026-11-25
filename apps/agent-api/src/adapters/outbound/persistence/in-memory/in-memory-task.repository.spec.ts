import { describe, expect, it } from 'vitest'

import { createTask } from '../../../../domain/entities/task.js'
import { createPermissionSet } from '../../../../domain/value-objects/permission-set.js'
import { InMemoryTaskRepository } from './in-memory-task.repository.js'

describe('InMemoryTaskRepository', () => {
  it('guarda e recupera a última versão da tarefa', async () => {
    const repository = new InMemoryTaskRepository()
    const task = createTask({
      id: 't1',
      prompt: 'x',
      permissions: createPermissionSet([]),
      createdAt: new Date(),
    })

    await repository.save(task)
    await repository.save({ ...task, status: 'rejected' })

    expect((await repository.findById('t1'))?.status).toBe('rejected')
  })

  it('devolve undefined quando não existe', async () => {
    await expect(
      new InMemoryTaskRepository().findById('nada'),
    ).resolves.toBeUndefined()
  })
})
