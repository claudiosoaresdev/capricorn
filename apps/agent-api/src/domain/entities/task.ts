import { InvalidTaskTransitionError } from '../errors/domain-error.js'
import type { PermissionSet } from '../value-objects/permission-set.js'
import { createTaskId, type TaskId } from '../value-objects/task-id.js'

export type TaskStatus =
  'pending_approval' | 'running' | 'completed' | 'failed' | 'rejected'

export interface Task {
  readonly id: TaskId
  readonly prompt: string
  readonly permissions: PermissionSet
  readonly status: TaskStatus
  readonly createdAt: Date
  readonly output?: string
}

export interface CreateTaskInput {
  readonly id: string
  readonly prompt: string
  readonly permissions: PermissionSet
  readonly createdAt: Date
}

const TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  pending_approval: ['running', 'rejected'],
  running: ['completed', 'failed'],
  completed: [],
  failed: [],
  rejected: [],
}

function transition(task: Task, to: TaskStatus, output?: string): Task {
  if (!TRANSITIONS[task.status].includes(to)) {
    throw new InvalidTaskTransitionError(task.status, to)
  }
  return output === undefined
    ? { ...task, status: to }
    : { ...task, status: to, output }
}

export function createTask(input: CreateTaskInput): Task {
  return {
    id: createTaskId(input.id),
    prompt: input.prompt,
    permissions: input.permissions,
    status: 'pending_approval',
    createdAt: input.createdAt,
  }
}

export const startTask = (task: Task): Task => transition(task, 'running')

export const rejectTask = (task: Task): Task => transition(task, 'rejected')

export const completeTask = (task: Task, output: string): Task =>
  transition(task, 'completed', output)

export const failTask = (task: Task, reason: string): Task =>
  transition(task, 'failed', reason)
