import type { Task } from '../../../domain/entities/task.js'

export interface TaskRepositoryPort {
  save(task: Task): Promise<void>
  findById(id: string): Promise<Task | undefined>
}
