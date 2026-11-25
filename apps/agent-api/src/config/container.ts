import { LogNotifier } from '../adapters/outbound/chat/log-notifier.adapter.js'
import { ClaudeCodeExecutor } from '../adapters/outbound/claude-code/claude-code-executor.adapter.js'
import { EchoAgentBrain } from '../adapters/outbound/mastra/echo-agent-brain.adapter.js'
import { InMemoryTaskRepository } from '../adapters/outbound/persistence/in-memory/in-memory-task.repository.js'
import { SystemClock } from '../adapters/outbound/system/system-clock.adapter.js'
import { UuidIdGenerator } from '../adapters/outbound/system/uuid-id-generator.adapter.js'
import type { ApproveActionPort } from '../application/ports/inbound/approve-action.port.js'
import type { DelegateCodeTaskPort } from '../application/ports/inbound/delegate-code-task.port.js'
import type { HandleMessagePort } from '../application/ports/inbound/handle-message.port.js'
import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type { ChatNotifierPort } from '../application/ports/outbound/chat-notifier.port.js'
import type { CodeExecutorPort } from '../application/ports/outbound/code-executor.port.js'
import { ApproveAction } from '../application/use-cases/approve-action.use-case.js'
import { DelegateCodeTask } from '../application/use-cases/delegate-code-task.use-case.js'
import { HandleMessage } from '../application/use-cases/handle-message.use-case.js'
import type { AppConfig } from './env.js'

export interface Container {
  readonly handleMessage: HandleMessagePort
  readonly delegateCodeTask: DelegateCodeTaskPort
  readonly approveAction: ApproveActionPort
}

/** Substituições pontuais (testes, ou trocar um adapter por outro). */
export interface ContainerOverrides {
  readonly executor?: CodeExecutorPort
  readonly notifier?: ChatNotifierPort
  readonly brain?: AgentBrainPort
}

/** Composition root: o único lugar que liga porta → adapter. */
export function createContainer(
  config: AppConfig,
  overrides: ContainerOverrides = {},
): Container {
  const executor =
    overrides.executor ??
    new ClaudeCodeExecutor({
      binary: config.claudeBin,
      cwd: config.claudeWorkdir,
    })
  const notifier =
    overrides.notifier ??
    new LogNotifier((line) => process.stdout.write(`${line}\n`))
  const brain = overrides.brain ?? new EchoAgentBrain()
  const tasks = new InMemoryTaskRepository()

  const runDeps = { executor, tasks, notifier }

  return {
    handleMessage: new HandleMessage({ brain, notifier }),
    delegateCodeTask: new DelegateCodeTask({
      ...runDeps,
      clock: new SystemClock(),
      ids: new UuidIdGenerator(),
    }),
    approveAction: new ApproveAction(runDeps),
  }
}
