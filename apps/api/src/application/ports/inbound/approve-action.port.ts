import type { Task } from '../../../domain/entities/task.js'

export interface ApproveActionInput {
  readonly taskId: string
  readonly approved: boolean
}

export interface ApproveActionPort {
  execute(input: ApproveActionInput): Promise<Task>
}
