import {
  completeTask,
  failTask,
  startTask,
  type Task,
} from '../../domain/entities/task.js'
import type { ChatNotifierPort } from '../ports/outbound/chat-notifier.port.js'
import type { CodeExecutorPort } from '../ports/outbound/code-executor.port.js'
import type { TaskRepositoryPort } from '../ports/outbound/task-repository.port.js'

export interface RunTaskDeps {
  readonly executor: CodeExecutorPort
  readonly tasks: TaskRepositoryPort
  readonly notifier: ChatNotifierPort
}

/** Executa uma tarefa já autorizada e registra o desfecho. */
export async function runTask(task: Task, deps: RunTaskDeps): Promise<Task> {
  const running = startTask(task)
  await deps.tasks.save(running)

  let output: string
  try {
    const result = await deps.executor.execute({
      prompt: running.prompt,
      allowedTools: running.permissions.allowedTools,
    })
    output = result.output
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const failed = failTask(running, reason)
    await deps.tasks.save(failed)
    await deps.notifier.notify(`Tarefa ${failed.id} falhou: ${reason}`)
    return failed
  }

  const completed = completeTask(running, output)
  await deps.tasks.save(completed)
  await deps.notifier.notify(`Tarefa ${completed.id} concluída:\n${output}`)
  return completed
}
