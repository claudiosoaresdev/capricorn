import { createTask, type Task } from '../../domain/entities/task.js'
import { requiresApproval } from '../../domain/services/risk-policy.js'
import { createPermissionSet } from '../../domain/value-objects/permission-set.js'
import type {
  DelegateCodeTaskInput,
  DelegateCodeTaskPort,
} from '../ports/inbound/delegate-code-task.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import { runTask, type RunTaskDeps } from './run-task.js'

export interface DelegateCodeTaskDeps extends RunTaskDeps {
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export class DelegateCodeTask implements DelegateCodeTaskPort {
  private readonly deps: DelegateCodeTaskDeps

  constructor(deps: DelegateCodeTaskDeps) {
    this.deps = deps
  }

  async execute(input: DelegateCodeTaskInput): Promise<Task> {
    const permissions = createPermissionSet(input.allowedTools)
    const task = createTask({
      id: this.deps.ids.next(),
      prompt: input.prompt,
      permissions,
      createdAt: this.deps.clock.now(),
    })

    if (requiresApproval(permissions)) {
      await this.deps.tasks.save(task)
      await this.deps.notifier.notify(
        `Tarefa ${task.id} aguarda aprovação (ferramentas: ${permissions.allowedTools.join(', ')}).`,
      )
      return task
    }

    return runTask(task, this.deps)
  }
}
