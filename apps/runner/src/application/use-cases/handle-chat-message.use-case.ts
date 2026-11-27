import type { ChatMessageCommand } from '@capricorn/agents'

import { CLAUDE_LOGIN_REQUIRED } from '../claude-errors.js'
import type {
  AgentBrainPort,
  BrainChunk,
} from '../ports/outbound/agent-brain.port.js'
import type { ClaudeAuthPort } from '../ports/outbound/claude-code.port.js'
import type {
  CloudLinkPort,
  RunEventPayload,
} from '../ports/outbound/cloud-link.port.js'
import type { ConfigStorePort } from '../ports/outbound/config-store.port.js'
import type { RunRegistry } from '../run-registry.js'

export const PROJECT_NOT_HERE = 'Projeto não está neste computador'
export const REPLY_FAILED = 'Falha ao gerar a resposta'

type Done = Extract<BrainChunk, { kind: 'done' }>
type Finished = Extract<RunEventPayload, { type: 'run.finished' }>
type FinishedFields = Omit<Finished, 'type' | 'runId' | 'seq' | 'status'>

const empty = (error?: string): FinishedFields => ({
  text: '',
  ...(error === undefined ? {} : { error }),
  costUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
})

const fromDone = ({ kind: _, ...fields }: Done): FinishedFields => fields

/** Lança o motivo da falha já como `run.finished` (login, projeto). */
class RunFailure extends Error {}

export interface HandleChatMessageDeps {
  readonly brain: AgentBrainPort
  readonly claudeAuth: ClaudeAuthPort
  readonly config: ConfigStorePort
  readonly link: Pick<CloudLinkPort, 'send'>
  readonly runs: RunRegistry
}

/**
 * Responde uma mensagem do chat em stream para a nuvem.
 *
 * Toda execução emite `run.started` (`seq` 0) e termina com um `run.finished` só, com `seq`
 * crescente de 1 em 1 entre eles. `run.started` sai quando a execução ganha vaga (no máximo
 * `MAX_CONCURRENT_RUNS` ao mesmo tempo; as outras esperam em fila FIFO). Cancelada ainda na
 * fila: `run.started` e logo `run.finished{status:'cancelled'}` (`seq` 0 e 1), sem chamar o
 * cérebro. Cancelada pelo `CancelRun` enquanto roda: `status:'cancelled'`, com o texto e o
 * erro que o cérebro devolver. Falha (login do Claude Code, projeto fora deste computador,
 * erro do cérebro ou exceção inesperada): `status:'failed'` com `error` em pt-BR.
 * Cada perfil da memória que o agente atualizar (`update_profile`) sai como `agent.profile`
 * pelo mesmo outbox (com ack e reenvio), antes do `run.finished`; cada pedido de contratação da Capri
 * (`propose_hire`) sai igual, como `approval.requested`.
 * `execute` resolve depois do `run.finished` e nunca rejeita.
 */
export class HandleChatMessage {
  constructor(private readonly deps: HandleChatMessageDeps) {}

  async execute(command: ChatMessageCommand): Promise<void> {
    const { runId } = command.payload
    const { runs, link } = this.deps
    let seq = 0
    const emit = (
      event:
        | { type: 'run.delta'; text: string }
        | { type: 'run.tool'; name: string; summary: string }
        | ({
            type: 'run.finished'
            status: Finished['status']
          } & FinishedFields)
        | { type: 'run.started' },
    ) => link.send({ ...event, runId, seq: seq++ } as RunEventPayload)

    const controller = runs.register(runId)
    const finish = (status: Finished['status'], fields: FinishedFields) =>
      emit({
        type: 'run.finished',
        status: controller.signal.aborted ? 'cancelled' : status,
        ...fields,
      })

    const gotSlot = await runs.acquire(controller.signal)
    emit({ type: 'run.started' })
    if (!gotSlot) {
      finish('cancelled', empty())
      runs.unregister(runId)
      return
    }
    try {
      const done = await this.reply(command, controller.signal, emit)
      finish(done.error === undefined ? 'completed' : 'failed', fromDone(done))
    } catch (error) {
      finish(
        'failed',
        empty(error instanceof RunFailure ? error.message : REPLY_FAILED),
      )
    } finally {
      runs.unregister(runId)
      runs.release()
    }
  }

  private async reply(
    command: ChatMessageCommand,
    signal: AbortSignal,
    emit: (
      event:
        | { type: 'run.delta'; text: string }
        | { type: 'run.tool'; name: string; summary: string },
    ) => void,
  ): Promise<Done> {
    const { runId, projectId, agentId, text, history, agent } = command.payload
    if (!(await this.deps.claudeAuth.isLoggedIn())) {
      throw new RunFailure(CLAUDE_LOGIN_REQUIRED)
    }
    const config = await this.deps.config.load()
    const project = config.projects.find((p) => p.projectId === projectId)
    if (project === undefined) throw new RunFailure(PROJECT_NOT_HERE)

    const chunks = this.deps.brain.reply({
      agentId,
      brief: agent,
      cwd: project.path,
      text,
      history,
      signal,
    })
    for await (const chunk of chunks) {
      if (chunk.kind === 'done') return chunk
      if (chunk.kind === 'text') emit({ type: 'run.delta', text: chunk.text })
      else if (chunk.kind === 'profile') {
        // fora da sequência do run (sem `seq`), mas pelo mesmo outbox: sai antes do `run.finished`
        this.deps.link.send({
          type: 'agent.profile',
          runId,
          agentId,
          profile: chunk.profile,
        })
      } else if (chunk.kind === 'approval') {
        // idem: pedido do Sua vez, fora da sequência do run e antes do `run.finished`
        this.deps.link.send({
          type: 'approval.requested',
          runId,
          agentId,
          kind: 'hire',
          request: chunk.proposal,
        })
      } else
        emit({ type: 'run.tool', name: chunk.name, summary: chunk.summary })
    }
    // contrato do cérebro quebrado: terminou sem `done`
    throw new Error('O cérebro terminou sem done')
  }
}
