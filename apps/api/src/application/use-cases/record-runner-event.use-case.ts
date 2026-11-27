import type { RunEvent, RunnerEvent } from '@capricorn/agents'
import type {
  ChatMessageRepository,
  ChatMessageStatusName,
  CloudCommandRepository,
  ProjectRunnerRepository,
  RunEventRepository,
  RunRepository,
  RunStatusName,
} from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { RunHub } from '../services/run-hub.js'

/** Eventos que o runner manda depois do `runner.hello`. */
export type RecordableRunnerEvent = Exclude<
  RunnerEvent,
  { type: 'runner.hello' }
>

/**
 * - `applied`: gravado e aplicado (e publicado no `RunHub`).
 * - `duplicate`: o `id` já tinha chegado; nada muda.
 * - `ignored`: execução desconhecida, de projeto de outro runner ou já terminada.
 *
 * Nos três casos o gateway confirma (`ack`): o runner para de reenviar.
 */
export type RecordOutcome = 'applied' | 'duplicate' | 'ignored'

export interface RecordRunnerEventDeps {
  readonly runs: Pick<RunRepository, 'findById' | 'transition'>
  readonly runEvents: Pick<RunEventRepository, 'insertIgnoringDuplicate'>
  readonly projectRunners: Pick<ProjectRunnerRepository, 'findByProject'>
  readonly chatMessages: Pick<
    ChatMessageRepository,
    'create' | 'updateStatusByRun'
  >
  readonly cloudCommands: Pick<CloudCommandRepository, 'ack'>
  readonly hub: Pick<RunHub, 'publish'>
  readonly clock: ClockPort
}

const ACTIVE: readonly RunStatusName[] = ['queued', 'running']
const CANCELLED_TEXT = 'Execução cancelada.'

type Finished = Extract<RunEvent, { type: 'run.finished' }>['payload']

/**
 * Evento de um runner conectado. Idempotente pelo `id` do envelope; só vale para execuções de
 * projetos atendidos por este runner e ainda não terminadas — um runner que caiu e rodou de
 * novo um `chat.message` reenviado manda um `run.*` novo para uma execução já terminada, e
 * isso é ignorado (o chat termina com uma mensagem só).
 */
export class RecordRunnerEvent {
  constructor(private readonly deps: RecordRunnerEventDeps) {}

  async execute(
    runnerId: string,
    event: RecordableRunnerEvent,
  ): Promise<RecordOutcome> {
    if (event.type === 'ack') {
      await this.deps.cloudCommands.ack(
        runnerId,
        event.payload.id,
        this.deps.clock.now(),
      )
      return 'applied'
    }
    const { runId, seq } = event.payload
    const run = await this.deps.runs.findById(runId)
    if (!run || !ACTIVE.includes(run.status)) return 'ignored'
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    if (owner?.runnerId !== runnerId) return 'ignored'

    const inserted = await this.deps.runEvents.insertIgnoringDuplicate({
      id: event.id,
      runId,
      seq,
      type: event.type,
      payload: event.payload,
    })
    if (!inserted) return 'duplicate'

    if (event.type === 'run.started') {
      await this.deps.runs.transition(runId, ['queued'], { status: 'running' })
      await this.deps.chatMessages.updateStatusByRun(
        runId,
        'person',
        'delivered',
      )
    } else if (
      event.type === 'run.finished' &&
      !(await this.finish(run.chatId, event.payload))
    ) {
      // outro `run.finished` (id diferente) terminou a execução antes: este não vale
      return 'ignored'
    }
    this.deps.hub.publish(runId, event)
    return 'applied'
  }

  private async finish(chatId: string, finished: Finished): Promise<boolean> {
    // update condicional: entre entregas repetidas ou concorrentes, só uma termina a execução
    const won = await this.deps.runs.transition(finished.runId, ACTIVE, {
      status: finished.status,
      error: finished.error ?? null,
      sessionId: finished.sessionId ?? null,
      costUsd: finished.costUsd,
      inputTokens: finished.inputTokens,
      outputTokens: finished.outputTokens,
      finishedAt: this.deps.clock.now(),
    })
    if (!won) return false
    const status: ChatMessageStatusName =
      finished.status === 'completed' ? 'done' : 'failed'
    await this.deps.chatMessages.create({
      chatId,
      role: 'agent',
      text: agentText(finished),
      status,
      runId: finished.runId,
    })
    await this.deps.chatMessages.updateStatusByRun(
      finished.runId,
      'person',
      status,
    )
    return true
  }
}

function agentText(finished: Finished): string {
  if (finished.text !== '') return finished.text
  if (finished.status === 'cancelled') return CANCELLED_TEXT
  return finished.error ?? ''
}
