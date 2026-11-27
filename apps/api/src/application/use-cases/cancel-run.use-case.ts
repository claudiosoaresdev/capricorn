import type { RunCancelCommand } from '@capricorn/agents'
import type { CloudCommandRepository } from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import type { RunHub } from '../services/run-hub.js'
import {
  type AgentChatInput,
  findOwnRun,
  type OwnRunDeps,
  runnerOfProject,
  type RunnerOfProjectDeps,
} from './agent-chat-access.js'

export interface CancelRunDeps extends OwnRunDeps, RunnerOfProjectDeps {
  readonly cloudCommands: Pick<CloudCommandRepository, 'enqueue'>
  readonly hub: Pick<RunHub, 'isOnline' | 'send'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

/**
 * Pede ao runner que pare a execução: `run.cancel` na fila e, com o runner ligado, na hora.
 * O fim vem do runner (`run.finished` `cancelled`). Execução já terminada: nada a fazer
 * (idempotente).
 */
export class CancelRun {
  constructor(private readonly deps: CancelRunDeps) {}

  async execute(input: AgentChatInput & { readonly runId: string }) {
    const run = await findOwnRun(this.deps, input)
    if (run.status !== 'queued' && run.status !== 'running') return
    const { runnerId } = await runnerOfProject(this.deps, run.projectId)
    if (runnerId === null) return
    const command: RunCancelCommand = {
      id: this.deps.ids.next(),
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: run.id },
    }
    await this.deps.cloudCommands.enqueue({
      id: command.id,
      runnerId,
      type: command.type,
      payload: command.payload,
      createdAt: this.deps.clock.now(),
    })
    this.deps.hub.send(runnerId, command)
  }
}
