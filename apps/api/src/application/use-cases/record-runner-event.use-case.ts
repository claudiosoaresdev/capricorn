import {
  type AgentProfileEvent,
  memoryProfileSchema,
  type RunEvent,
  type RunnerEvent,
} from '@capricorn/agents'
import type {
  AgentTransactionRepositories,
  ChatMessageStatusName,
  CloudCommandRepository,
  ProjectRunnerRepository,
  RunRepository,
  RunStatusName,
} from '@capricorn/database'

import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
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
 * - `ignored`: execução desconhecida, de projeto de outro runner ou já terminada; ou um
 *   `agent.profile` recusado (execução de outro agente ou runner, perfil fora do schema).
 *
 * Nos três casos o gateway confirma (`ack`): o runner para de reenviar.
 */
export type RecordOutcome = 'applied' | 'duplicate' | 'ignored'

export interface RecordRunnerEventDeps {
  readonly runs: Pick<RunRepository, 'findById'>
  readonly projectRunners: Pick<ProjectRunnerRepository, 'findByProject'>
  /** Gravar o evento e aplicá-lo (execução e mensagens) é uma unidade só. */
  readonly transaction: AgentRepositories['transaction']
  readonly cloudCommands: Pick<CloudCommandRepository, 'ack'>
  readonly hub: Pick<RunHub, 'publish'>
  readonly clock: ClockPort
}

const ACTIVE: readonly RunStatusName[] = ['queued', 'running']
/**
 * `seq` do `agent.profile` gravado em `RunEvent` só para descartar o reenvio pelo `id`: fica
 * fora do acompanhamento do chat, que lê `seq > after` com `after >= -1`.
 */
const PROFILE_EVENT_SEQ = -1
const CANCELLED_TEXT = 'Execução cancelada.'

type Finished = Extract<RunEvent, { type: 'run.finished' }>['payload']

/** Outro `run.finished` (id diferente) já terminou a execução: desfaz a gravação deste. */
class SupersededFinish extends Error {}

/**
 * Evento de um runner conectado. Idempotente pelo `id` do envelope; só vale para execuções de
 * projetos atendidos por este runner e ainda não terminadas — um runner que caiu e rodou de
 * novo um `chat.message` reenviado manda um `run.*` novo para uma execução já terminada, e
 * isso é ignorado (o chat termina com uma mensagem só).
 *
 * Um `run.started` (id novo) para uma execução já em andamento é um recomeço: o runner caiu
 * no meio e rodou de novo do `seq` 0. Os eventos gravados da tentativa anterior são apagados
 * na mesma transação e o `run.started` é publicado — quem acompanha zera o que montou.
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
    if (event.type === 'agent.profile') {
      return this.recordProfile(runnerId, event)
    }
    const { runId, seq } = event.payload
    const run = await this.deps.runs.findById(runId)
    if (!run || !ACTIVE.includes(run.status)) return 'ignored'
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    if (owner?.runnerId !== runnerId) return 'ignored'

    let outcome: RecordOutcome
    try {
      // tudo ou nada: se algo falhar depois do insert, o evento some junto e o reenvio do
      // runner (mesmo id) aplica de novo, em vez de cair como repetido
      outcome = await this.deps.transaction(async (tx) => {
        const inserted = await tx.runEvents.insertIgnoringDuplicate({
          id: event.id,
          runId,
          seq,
          type: event.type,
          payload: event.payload,
        })
        if (!inserted) return 'duplicate'
        if (event.type === 'run.started') {
          const began = await tx.runs.transition(runId, ['queued'], {
            status: 'running',
          })
          // já estava em andamento: o runner caiu e rodou de novo (seq volta a 0) — o que
          // ficou gravado da tentativa anterior sai, para não misturar dois streams
          if (!began) await tx.runEvents.deleteByRun(runId, event.id)
          await tx.chatMessages.updateStatusByRun(runId, 'person', 'delivered')
        } else if (event.type === 'run.finished') {
          await this.finish(tx, run.chatId, event.payload)
        }
        return 'applied'
      })
    } catch (error) {
      if (error instanceof SupersededFinish) return 'ignored'
      throw error
    }
    if (outcome === 'duplicate') return outcome
    this.deps.hub.publish(runId, event)
    return 'applied'
  }

  /**
   * Perfil da memória vindo da tool `update_profile` (spec 6.6): substitui o perfil inteiro do
   * agente (o último vale). Só se a execução existe, é desse agente e de um projeto deste
   * runner, e o perfil passa no schema; vale também para execução já terminada (o runner manda
   * antes do `run.finished`, mas a entrega pode chegar depois). Não mexe na execução nem vai
   * para quem acompanha o chat.
   */
  private async recordProfile(
    runnerId: string,
    event: AgentProfileEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId } = event.payload
    const profile = memoryProfileSchema.safeParse(event.payload.profile)
    if (!profile.success) return 'ignored'
    const run = await this.deps.runs.findById(runId)
    if (run?.agentId !== agentId) return 'ignored'
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    if (owner?.runnerId !== runnerId) return 'ignored'

    return this.deps.transaction(async (tx) => {
      // reenvio de um perfil antigo (o ack se perdeu) não volta o perfil para trás
      const inserted = await tx.runEvents.insertIgnoringDuplicate({
        id: event.id,
        runId,
        seq: PROFILE_EVENT_SEQ,
        type: event.type,
        payload: { ...event.payload, profile: profile.data },
      })
      if (!inserted) return 'duplicate'
      await tx.agents.updateMemoryProfile(
        agentId,
        profile.data,
        this.deps.clock.now(),
      )
      return 'applied'
    })
  }

  private async finish(
    tx: AgentTransactionRepositories,
    chatId: string,
    finished: Finished,
  ): Promise<void> {
    // update condicional: entre entregas repetidas ou concorrentes, só uma termina a execução
    const won = await tx.runs.transition(finished.runId, ACTIVE, {
      status: finished.status,
      error: finished.error ?? null,
      sessionId: finished.sessionId ?? null,
      costUsd: finished.costUsd,
      inputTokens: finished.inputTokens,
      outputTokens: finished.outputTokens,
      finishedAt: this.deps.clock.now(),
    })
    if (!won) throw new SupersededFinish()
    const status: ChatMessageStatusName =
      finished.status === 'completed' ? 'done' : 'failed'
    await tx.chatMessages.create({
      chatId,
      role: 'agent',
      text: agentText(finished),
      status,
      runId: finished.runId,
    })
    await tx.chatMessages.updateStatusByRun(finished.runId, 'person', status)
  }
}

function agentText(finished: Finished): string {
  if (finished.text !== '') return finished.text
  if (finished.status === 'cancelled') return CANCELLED_TEXT
  return finished.error ?? ''
}
