import type { TaskRepositoryPort } from '../../../../application/ports/outbound/task-repository.port.js'
import type { Task } from '../../../../domain/entities/task.js'

/** Repositório em memória: bom para dev e testes; troque por Prisma depois. */
export class InMemoryTaskRepository implements TaskRepositoryPort {
  private readonly tasks = new Map<string, Task>()

  async save(task: Task): Promise<void> {
    this.tasks.set(task.id, task)
  }

  async findById(id: string): Promise<Task | undefined> {
    return this.tasks.get(id)
  }
}
