import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type { ChatNotifierPort } from '../application/ports/outbound/chat-notifier.port.js'
import type { ClockPort } from '../application/ports/outbound/clock.port.js'
import type {
  CodeExecutorPort,
  CodeTaskRequest,
  CodeTaskResult,
} from '../application/ports/outbound/code-executor.port.js'
import type { IdGeneratorPort } from '../application/ports/outbound/id-generator.port.js'
import type { TaskRepositoryPort } from '../application/ports/outbound/task-repository.port.js'
import type { Task } from '../domain/entities/task.js'

export class FakeCodeExecutor implements CodeExecutorPort {
  readonly calls: CodeTaskRequest[] = []
  result: CodeTaskResult = { output: 'feito' }
  error: unknown = undefined

  async execute(request: CodeTaskRequest): Promise<CodeTaskResult> {
    this.calls.push(request)
    if (this.error !== undefined) {
      throw this.error
    }
    return this.result
  }
}

export class RecordingNotifier implements ChatNotifierPort {
  readonly messages: string[] = []

  async notify(message: string): Promise<void> {
    this.messages.push(message)
  }
}

export class FakeTaskRepository implements TaskRepositoryPort {
  readonly saved: Task[] = []

  async save(task: Task): Promise<void> {
    this.saved.push(task)
  }

  async findById(id: string): Promise<Task | undefined> {
    return this.saved.filter((task) => task.id === id).at(-1)
  }
}

export const fixedClock: ClockPort = {
  now: () => new Date('2026-01-01T00:00:00Z'),
}

export function sequentialIds(): IdGeneratorPort {
  let count = 0
  return { next: () => `task-${++count}` }
}

export class FakeAgentBrain implements AgentBrainPort {
  error: unknown = undefined

  async reply(message: string): Promise<string> {
    if (this.error !== undefined) {
      throw this.error
    }
    return `eco: ${message}`
  }
}
