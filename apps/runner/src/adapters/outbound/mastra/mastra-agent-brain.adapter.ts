import {
  cliAliasFor,
  type HireProposal,
  type MemoryProfile,
} from '@capricorn/agents'

import type {
  AgentBrainPort,
  AgentReplyInput,
  BrainChunk,
} from '../../../application/ports/outbound/agent-brain.port.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import {
  type AgentLanguageModel,
  createAgentFromBrief,
} from './agent-from-brief.js'
import type { AgentModelRequest } from './agent-model.js'
import { AsyncQueue } from './async-queue.js'
import {
  type ClaudeToolEvent,
  createClaudeCodeTool,
} from './claude-code.tool.js'
import { createProposeHireTool } from './propose-hire.tool.js'
import { createUpdateProfileTool } from './update-profile.tool.js'

export const REPLY_CANCELLED = 'Resposta cancelada'

const failure = (error: unknown) =>
  `Falha ao gerar a resposta: ${error instanceof Error ? error.message : String(error)}`

type Done = Extract<BrainChunk, { kind: 'done' }>

const emptyDone = (error: string): Done => ({
  kind: 'done',
  text: '',
  costUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  error,
})

/** Pedaço do `fullStream` do Mastra, só no que o cérebro lê. */
interface MastraChunk {
  type: string
  payload?: unknown
}

type Item =
  | { from: 'model'; chunk: MastraChunk }
  | { from: 'tool'; event: ClaudeToolEvent }
  | { from: 'profile'; profile: MemoryProfile }
  | { from: 'approval'; proposal: HireProposal }
  | { from: 'crash'; error: unknown }

/** `providerMetadata['claude-code'].costUsd` do `finish`: o custo do Claude Code que pensou a resposta. */
const brainCost = (payload: {
  providerMetadata?: Record<string, Record<string, unknown> | undefined>
  metadata?: {
    providerMetadata?: Record<string, Record<string, unknown> | undefined>
  }
}) => {
  const cost = (payload.providerMetadata ??
    payload.metadata?.providerMetadata)?.['claude-code']?.costUsd
  return typeof cost === 'number' ? cost : 0
}

/**
 * Cérebro dos agentes: `Agent` do Mastra montado pelo resumo (`input.brief`) que chega no `chat.message`, com o
 * Claude Code como modelo (`ai-sdk-provider-claude-code`, login do terminal, sem chave da Anthropic). As tools
 * `claude_code` (no modelo de trabalho, `brief.workModelId`) e `update_profile` rodam dentro do CLI do cérebro
 * pela ponte MCP; o que elas contam chega por callback e é juntado, na ordem em que acontece, ao `fullStream`
 * do Mastra.
 *
 * Mapeia: `text-delta` → `text`; evento `tool` da tool → `tool`; perfil válido do `update_profile` →
 * `profile`; proposta válida do `propose_hire` (só quando o `brief` tem `hiring`) → `approval`; fim → um único `done`, o último.
 * No `done`: `sessionId` é o do último `claude_code` desta resposta; `costUsd` soma o custo do cérebro
 * (`total_cost_usd` do CLI, em `providerMetadata['claude-code'].costUsd`) e o das chamadas da tool; os tokens
 * somam os do cérebro (`usage` do Mastra) e os da tool. Os `delta` da tool não viram texto do chat: o agente
 * resume o que o Claude Code leu na própria resposta.
 *
 * Abort: o modelo e a tool usam um sinal local, que cai com o `input.signal` ou quando quem lê para de ler
 * (por exemplo, se o envio para a nuvem falhar), para o CLI não continuar rodando sem ninguém ouvindo.
 */
export class MastraAgentBrain implements AgentBrainPort {
  constructor(
    private readonly claude: ClaudeCodePort,
    private readonly createModel: (
      request: AgentModelRequest,
    ) => AgentLanguageModel,
  ) {}

  async *reply(input: AgentReplyInput): AsyncIterable<BrainChunk> {
    const queue = new AsyncQueue<Item>()
    // sinal desta resposta: cai junto com o da execução ou quando quem lê para de ler
    const local = new AbortController()
    const stop = () => local.abort()
    if (input.signal.aborted) stop()
    else input.signal.addEventListener('abort', stop, { once: true })
    let stream
    try {
      const agent = createAgentFromBrief({
        brief: input.brief,
        model: this.createModel({
          cwd: input.cwd,
          brief: input.brief,
          tools: {
            claude_code: createClaudeCodeTool(
              this.claude,
              input.cwd,
              cliAliasFor(input.brief.workModelId),
              local.signal,
              (event) => queue.push({ from: 'tool', event }),
              input.permission,
            ),
            update_profile: createUpdateProfileTool((profile) =>
              queue.push({ from: 'profile', profile }),
            ),
            // só a Capri (agente com `hiring`) pede contratação
            ...(input.brief.hiring === undefined
              ? {}
              : {
                  propose_hire: createProposeHireTool((proposal) =>
                    queue.push({ from: 'approval', proposal }),
                  ),
                }),
          },
        }),
      })
      stream = await agent.stream(
        [
          ...input.history.map((message) =>
            message.role === 'person'
              ? { role: 'user' as const, content: message.text }
              : { role: 'assistant' as const, content: message.text },
          ),
          { role: 'user' as const, content: input.text },
        ],
        { abortSignal: local.signal },
      )
    } catch (error) {
      input.signal.removeEventListener('abort', stop)
      yield emptyDone(failure(error))
      return
    }

    const fullStream = stream.fullStream as AsyncIterable<MastraChunk>
    const pump = (async () => {
      try {
        for await (const chunk of fullStream)
          queue.push({ from: 'model', chunk })
      } catch (error) {
        // o stream do Mastra não deveria lançar, mas `done` precisa sair sempre, uma vez só
        queue.push({ from: 'crash', error })
      } finally {
        queue.close()
      }
    })()

    let text = ''
    let error: string | undefined
    let sessionId: string | undefined
    let costUsd = 0
    let inputTokens = 0
    let outputTokens = 0

    try {
      for await (const item of queue) {
        if (item.from === 'crash') {
          error = input.signal.aborted ? REPLY_CANCELLED : failure(item.error)
        } else if (item.from === 'profile') {
          yield { kind: 'profile', profile: item.profile }
        } else if (item.from === 'approval') {
          yield { kind: 'approval', proposal: item.proposal }
        } else if (item.from === 'tool') {
          const event = item.event
          if (event.kind === 'tool') {
            yield { kind: 'tool', name: event.name, summary: event.summary }
          } else if (event.kind === 'result') {
            sessionId = event.sessionId
            costUsd += event.costUsd
            inputTokens += event.inputTokens
            outputTokens += event.outputTokens
          }
        } else {
          const chunk = item.chunk
          switch (chunk.type) {
            case 'text-delta': {
              const delta = (chunk.payload as { text: string }).text
              text += delta
              yield { kind: 'text', text: delta }
              break
            }
            case 'error':
              error = input.signal.aborted
                ? REPLY_CANCELLED
                : failure((chunk.payload as { error: unknown }).error)
              break
            case 'abort':
              error = REPLY_CANCELLED
              break
            case 'finish': {
              const payload = chunk.payload as Parameters<
                typeof brainCost
              >[0] & {
                output: {
                  usage: { inputTokens?: number; outputTokens?: number }
                }
              }
              costUsd += brainCost(payload)
              inputTokens += payload.output.usage.inputTokens ?? 0
              outputTokens += payload.output.usage.outputTokens ?? 0
              break
            }
          }
        }
      }
      await pump
    } finally {
      // quem lê parou (ou a resposta acabou): para o CLI do cérebro e a tool, e descarta o que ainda chegar
      input.signal.removeEventListener('abort', stop)
      local.abort()
      queue.close()
    }

    yield {
      kind: 'done',
      text,
      ...(sessionId === undefined ? {} : { sessionId }),
      costUsd,
      inputTokens,
      outputTokens,
      ...(error === undefined ? {} : { error }),
    }
  }
}
