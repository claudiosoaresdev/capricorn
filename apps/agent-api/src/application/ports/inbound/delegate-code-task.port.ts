import type { Task } from '../../../domain/entities/task.js'

export interface DelegateCodeTaskInput {
  readonly prompt: string
  readonly allowedTools: readonly string[]
}

export interface DelegateCodeTaskPort {
  execute(input: DelegateCodeTaskInput): Promise<Task>
}
