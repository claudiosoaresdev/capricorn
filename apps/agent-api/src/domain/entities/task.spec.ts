import { describe, expect, it } from 'vitest'

import { InvalidTaskTransitionError } from '../errors/domain-error.js'
import { createPermissionSet } from '../value-objects/permission-set.js'
import {
  completeTask,
  createTask,
  failTask,
  rejectTask,
  startTask,
} from './task.js'

const newTask = () =>
  createTask({
    id: 't1',
    prompt: 'faça algo',
    permissions: createPermissionSet(['Read']),
    createdAt: new Date('2026-01-01T00:00:00Z'),
  })

describe('Task', () => {
  it('nasce aguardando aprovação', () => {
    const task = newTask()
    expect(task.status).toBe('pending_approval')
    expect(task.id).toBe('t1')
  })

  it('segue o fluxo aprovado → executando → concluído', () => {
    const done = completeTask(startTask(newTask()), 'ok')
    expect(done.status).toBe('completed')
    expect(done.output).toBe('ok')
  })

  it('registra o motivo da falha', () => {
    const failed = failTask(startTask(newTask()), 'quebrou')
    expect(failed.status).toBe('failed')
    expect(failed.output).toBe('quebrou')
  })

  it('permite rejeitar uma tarefa pendente', () => {
    expect(rejectTask(newTask()).status).toBe('rejected')
  })

  it('bloqueia transições inválidas', () => {
    expect(() => completeTask(newTask(), 'x')).toThrow(
      InvalidTaskTransitionError,
    )
    expect(() => startTask(completeTask(startTask(newTask()), 'x'))).toThrow(
      /completed → running/,
    )
  })
})
