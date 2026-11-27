import type { RunCancelCommand } from '@capricorn/agents'

import type { RunRegistry } from '../run-registry.js'

/**
 * Cancela uma execução pelo `runId`: aborta o `signal` do cérebro (rodando) ou tira da fila.
 * Quem emite o `run.finished{status:'cancelled'}` é o `HandleChatMessage` da execução.
 * `runId` desconhecido (já terminou ou nunca chegou) não faz nada.
 */
export class CancelRun {
  constructor(private readonly runs: RunRegistry) {}

  execute(command: RunCancelCommand): Promise<void> {
    this.runs.cancel(command.payload.runId)
    return Promise.resolve()
  }
}
