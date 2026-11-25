import { rejectTask, type Task } from '../../domain/entities/task.js'
import { TaskNotFoundError } from '../../domain/errors/domain-error.js'
import type {
  ApproveActionInput,
  ApproveActionPort,
} from '../ports/inbound/approve-action.port.js'
import { runTask, type RunTaskDeps } from './run-task.js'

export class ApproveAction implements ApproveActionPort {
  private readonly deps: RunTaskDeps

  constructor(deps: RunTaskDeps) {
    this.deps = deps
  }

  async execute(input: ApproveActionInput): Promise<Task> {
    const task = await this.deps.tasks.findById(input.taskId)
    if (task === undefined) {
      throw new TaskNotFoundError(input.taskId)
    }

    if (input.approved) {
      return runTask(task, this.deps)
    }

    const rejected = rejectTask(task)
    await this.deps.tasks.save(rejected)
    await this.deps.notifier.notify(`Tarefa ${rejected.id} rejeitada.`)
    return rejected
  }
}
