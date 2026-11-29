import { type AgentPermissions, RUNNER_GONE_MESSAGE } from '@capricorn/agents'

import { CLAUDE_LOGIN_REQUIRED } from './claude-errors.js'
import type {
  AgentBrainPort,
  AgentReplyInput,
  BrainChunk,
} from './ports/outbound/agent-brain.port.js'
import type { ClaudeAuthPort } from './ports/outbound/claude-code.port.js'
import type {
  CloudLinkPort,
  RunEventPayload,
} from './ports/outbound/cloud-link.port.js'
import type { ConfigStorePort } from './ports/outbound/config-store.port.js'
import type { PermissionServerPort } from './ports/outbound/permission-server.port.js'
import { WorkspaceError } from './ports/outbound/workspace.port.js'
import { RunnerGone, type RunRegistry } from './run-registry.js'

export const PROJECT_NOT_HERE = 'Projeto não está neste computador'
export const REPLY_FAILED = 'Falha ao gerar a resposta'

type Done = Extract<BrainChunk, { kind: 'done' }>
type Finished = Extract<RunEventPayload, { type: 'run.finished' }>
type FinishedFields = Omit<Finished, 'type' | 'runId' | 'seq' | 'status'>

/** O que sai das tools do agente fora da sequência do run: quem chama decide o evento. */
export type RunSideChunk = Exclude<
  BrainChunk,
  { kind: 'text' | 'tool' | 'done' }
>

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

export interface RunExecutionDeps {
  readonly brain: AgentBrainPort
  readonly claudeAuth: ClaudeAuthPort
  readonly config: ConfigStorePort
  readonly link: Pick<CloudLinkPort, 'send'>
  readonly runs: RunRegistry
  readonly permissionServer: PermissionServerPort
}

export interface RunExecutionInput {
  readonly runId: string
  readonly agentId: string
  readonly projectId: string
  readonly permissions: AgentPermissions
  /** Pasta onde o agente trabalha, a partir da pasta do projeto (a própria ou a worktree do plano). */
  readonly cwd: (projectPath: string) => Promise<string>
  readonly brainInput: Omit<
    AgentReplyInput,
    'cwd' | 'projectPath' | 'permission' | 'signal'
  >
  /**
   * Chamado com o `cwd` quando o cérebro termina sem erro e sem cancelamento, antes do
   * `run.finished` `completed` (ex.: o commit na branch do plano). Não pode rejeitar.
   */
  readonly onCompleted?: (cwd: string) => Promise<void>
  /** Cada saída de tool (perfil, plano, feed…), na ordem, antes do `run.finished`. */
  readonly onChunk: (chunk: RunSideChunk) => void
}

/**
 * Uma execução do agente em stream para a nuvem (o `chat.message` e o `task.assign`).
 *
 * Toda execução emite `run.started` (`seq` 0) e termina com um `run.finished` só, com `seq`
 * crescente de 1 em 1 entre eles. `run.started` sai quando a execução ganha vaga (no máximo
 * `MAX_CONCURRENT_RUNS` ao mesmo tempo e uma por agente; as outras esperam em fila FIFO).
 * Cancelada ainda na fila: `run.started` e logo `run.finished{status:'cancelled'}` (`seq` 0 e 1), sem chamar o
 * cérebro. Cancelada pelo `CancelRun` enquanto roda: `status:'cancelled'`, com o texto e o
 * erro que o cérebro devolver. Falha (login do Claude Code, projeto fora deste computador,
 * worktree do plano — `WorkspaceError` com a mensagem dele —, erro do cérebro ou exceção inesperada):
 * `status:'failed'` com `error` em pt-BR.
 *
 * Permissões: cada execução abre uma sessão no servidor MCP local, no `cwd` da execução, com o nível de
 * cada ação, que o Claude Code da tool consulta. Pedido que precisa de você sai como
 * `approval.requested` (`permission`); a espera e a decisão saem como `run.tool` ("Esperando a Sua
 * vez · …", "Liberado · …", "Recusado · …"). A sessão fecha antes do `run.finished`. Cancelar recusa
 * as esperas e para o `claude`; o runner desligando com a execução esperando
 * ({@link RunRegistry.abandon}) termina `failed` com `RUNNER_GONE_MESSAGE`.
 * Resolve depois do `run.finished` e nunca rejeita.
 */
export async function executeRun(
  deps: RunExecutionDeps,
  input: RunExecutionInput,
): Promise<void> {
  const { runId, agentId } = input
  const { runs, link } = deps
  let seq = 0
  const emit = (
    event:
      | StreamEvent
      | ({ type: 'run.finished'; status: Finished['status'] } & FinishedFields)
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
    const done = await reply(deps, input, controller.signal, emit)
    finish(done.error === undefined ? 'completed' : 'failed', fromDone(done))
  } catch (error) {
    finish(
      'failed',
      empty(
        error instanceof RunFailure || error instanceof WorkspaceError
          ? error.message
          : REPLY_FAILED,
      ),
    )
  } finally {
    runs.unregister(runId)
    runs.release(agentId)
  }
}

async function reply(
  deps: RunExecutionDeps,
  input: RunExecutionInput,
  signal: AbortSignal,
  emit: (event: StreamEvent) => void,
): Promise<Done> {
  const { runId, projectId, agentId, permissions } = input
  if (!(await deps.claudeAuth.isLoggedIn())) {
    throw new RunFailure(CLAUDE_LOGIN_REQUIRED)
  }
  const config = await deps.config.load()
  const project = config.projects.find((p) => p.projectId === projectId)
  if (project === undefined) throw new RunFailure(PROJECT_NOT_HERE)
  const cwd = await input.cwd(project.path)

  const session = await deps.permissionServer.open({
    runId,
    agentId,
    cwd,
    permissions,
    // fora da sequência do run (sem `seq`), pelo mesmo outbox, como o pedido de contratação
    onAsk: (request) =>
      deps.link.send({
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
    const chunks = deps.brain.reply({
      ...input.brainInput,
      cwd,
      projectPath: project.path,
      signal,
      permission: {
        session: { mcpConfig: session.mcpConfig, toolName: session.toolName },
        levels: permissions,
      },
    })
    for await (const chunk of chunks) {
      if (chunk.kind === 'done') {
        if (chunk.error === undefined && !signal.aborted) {
          await input.onCompleted?.(cwd)
        }
        return chunk
      }
      if (chunk.kind === 'text') emit({ type: 'run.delta', text: chunk.text })
      else if (chunk.kind === 'tool')
        emit({ type: 'run.tool', name: chunk.name, summary: chunk.summary })
      // fora da sequência do run (sem `seq`), mas pelo mesmo outbox: sai antes do `run.finished`
      else input.onChunk(chunk)
    }
    // contrato do cérebro quebrado: terminou sem `done`
    throw new Error('O cérebro terminou sem done')
  } finally {
    // nada desta execução sai depois disto (nem a linha de uma decisão atrasada)
    await session.close()
  }
}
