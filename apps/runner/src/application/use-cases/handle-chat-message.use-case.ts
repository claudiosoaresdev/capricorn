import { type ChatMessageCommand, RUNNER_GONE_MESSAGE } from '@capricorn/agents'

import { CLAUDE_LOGIN_REQUIRED } from '../claude-errors.js'
import type {
  AgentBrainPort,
  BrainChunk,
  ClaudeCodePermission,
} from '../ports/outbound/agent-brain.port.js'
import type { ClaudeAuthPort } from '../ports/outbound/claude-code.port.js'
import type {
  CloudLinkPort,
  RunEventPayload,
} from '../ports/outbound/cloud-link.port.js'
import type { ConfigStorePort } from '../ports/outbound/config-store.port.js'
import type { PermissionServerPort } from '../ports/outbound/permission-server.port.js'
import { RunnerGone, type RunRegistry } from '../run-registry.js'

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

/** O que sai em sequência durante a resposta (entre `run.started` e `run.finished`). */
type StreamEvent =
  | { type: 'run.delta'; text: string }
  | { type: 'run.tool'; name: string; summary: string }

const fromDone = ({ kind: _, ...fields }: Done): FinishedFields => fields

/** Lança o motivo da falha já como `run.finished` (login, projeto). */
class RunFailure extends Error {}

export interface HandleChatMessageDeps {
  readonly brain: AgentBrainPort
  readonly claudeAuth: ClaudeAuthPort
  readonly config: ConfigStorePort
  readonly link: Pick<CloudLinkPort, 'send'>
  readonly runs: RunRegistry
  readonly permissionServer: PermissionServerPort
}

/**
 * Responde uma mensagem do chat em stream para a nuvem.
 *
 * Toda execução emite `run.started` (`seq` 0) e termina com um `run.finished` só, com `seq`
 * crescente de 1 em 1 entre eles. `run.started` sai quando a execução ganha vaga (no máximo
 * `MAX_CONCURRENT_RUNS` ao mesmo tempo e uma por agente; as outras esperam em fila FIFO).
 * Cancelada ainda na fila: `run.started` e logo `run.finished{status:'cancelled'}` (`seq` 0 e 1), sem chamar o
 * cérebro. Cancelada pelo `CancelRun` enquanto roda: `status:'cancelled'`, com o texto e o
 * erro que o cérebro devolver. Falha (login do Claude Code, projeto fora deste computador,
 * erro do cérebro ou exceção inesperada): `status:'failed'` com `error` em pt-BR.
 * Cada perfil da memória que o agente atualizar (`update_profile`) sai como `agent.profile`
 * pelo mesmo outbox (com ack e reenvio), antes do `run.finished`; cada pedido de contratação da Capri
 * (`propose_hire`) sai igual, como `approval.requested`.
 *
 * Permissões: cada execução abre uma sessão no servidor MCP local com o nível de cada ação do
 * `chat.message`, que o Claude Code da tool consulta. Pedido que precisa de você sai como
 * `approval.requested` (`permission`); a espera e a decisão saem como `run.tool` ("Esperando a Sua
 * vez · …", "Liberado · …", "Recusado · …"). A sessão fecha antes do `run.finished`. Cancelar recusa
 * as esperas e para o `claude`; o runner desligando com a execução esperando
 * ({@link RunRegistry.abandon}) termina `failed` com `RUNNER_GONE_MESSAGE`.
 * `execute` resolve depois do `run.finished` e nunca rejeita.
 */
export class HandleChatMessage {
  constructor(private readonly deps: HandleChatMessageDeps) {}

  async execute(command: ChatMessageCommand): Promise<void> {
    const { runId, agentId } = command.payload
    const { runs, link } = this.deps
    let seq = 0
    const emit = (
      event:
        | StreamEvent
        | ({
            type: 'run.finished'
            status: Finished['status']
          } & FinishedFields)
        | { type: 'run.started' },
    ) => link.send({ ...event, runId, seq: seq++ } as RunEventPayload)

    const controller = runs.register(runId)
    const finish = (status: Finished['status'], fields: FinishedFields) => {
      const { signal } = controller
      if (signal.aborted && signal.reason instanceof RunnerGone) {
        emit({
          type: 'run.finished',
          status: 'failed',
          ...fields,
          error: RUNNER_GONE_MESSAGE,
        })
      } else {
        emit({
          type: 'run.finished',
          status: signal.aborted ? 'cancelled' : status,
          ...fields,
        })
      }
    }

    const gotSlot = await runs.acquire(controller.signal, agentId)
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
      runs.release(agentId)
    }
  }

  private async reply(
    command: ChatMessageCommand,
    signal: AbortSignal,
    emit: (event: StreamEvent) => void,
  ): Promise<Done> {
    const { runId, projectId, agentId, permissions } = command.payload
    if (!(await this.deps.claudeAuth.isLoggedIn())) {
      throw new RunFailure(CLAUDE_LOGIN_REQUIRED)
    }
    const config = await this.deps.config.load()
    const project = config.projects.find((p) => p.projectId === projectId)
    if (project === undefined) throw new RunFailure(PROJECT_NOT_HERE)

    const session = await this.deps.permissionServer.open({
      runId,
      agentId,
      cwd: project.path,
      permissions,
      // fora da sequência do run (sem `seq`), pelo mesmo outbox, como o pedido de contratação
      onAsk: (request) =>
        this.deps.link.send({
          type: 'approval.requested',
          runId,
          agentId,
          kind: 'permission',
          request,
        }),
      onWaiting: (line) => emit({ type: 'run.tool', ...line }),
      onDecided: (line) => emit({ type: 'run.tool', ...line }),
      signal,
    })
    try {
      return await this.stream(command, project.path, signal, emit, {
        session: { mcpConfig: session.mcpConfig, toolName: session.toolName },
        levels: permissions,
      })
    } finally {
      // nada desta execução sai depois disto (nem a linha de uma decisão atrasada)
      await session.close()
    }
  }

  private async stream(
    command: ChatMessageCommand,
    cwd: string,
    signal: AbortSignal,
    emit: (event: StreamEvent) => void,
    permission: ClaudeCodePermission,
  ): Promise<Done> {
    const { runId, agentId, text, history, agent } = command.payload
    const chunks = this.deps.brain.reply({
      agentId,
      brief: agent,
      cwd,
      text,
      history,
      permission,
      signal,
      // no chat, só a Capri que pode planejar (`planning`) propõe plano; tarefas de plano vêm pelo `task.assign`
      tools: agent.planning === undefined ? [] : ['propose_plan'],
      squadMembers: [],
      squads: (agent.planning?.squads ?? []).map(({ id }) => ({ id })),
      resumeSessionId: null,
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
      } else if (chunk.kind === 'plan') {
        // idem: o rascunho do plano da Capri
        this.deps.link.send({
          type: 'plan.proposed',
          runId,
          agentId,
          plan: chunk.proposal,
        })
      } else if (chunk.kind === 'tool')
        emit({ type: 'run.tool', name: chunk.name, summary: chunk.summary })
      // `feed`, `subtasks` e `completion` só existem no `task.assign`: o chat não dá essas tools
    }
    // contrato do cérebro quebrado: terminou sem `done`
    throw new Error('O cérebro terminou sem done')
  }
}
