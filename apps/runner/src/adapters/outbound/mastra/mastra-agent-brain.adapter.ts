import type {
  AgentBrainPort,
  AgentReplyInput,
  BrainChunk,
} from '../../../application/ports/outbound/agent-brain.port.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import type { KeyVaultPort } from '../../../application/ports/outbound/key-vault.port.js'
import { type CapriModel, createCapriAgent } from './capri-agent.js'
import {
  type ClaudeResultChunkData,
  type ClaudeToolChunkData,
  createClaudeCodeTool,
} from './claude-code.tool.js'

export const ANTHROPIC_KEY_REQUIRED =
  'Configure a chave da Anthropic: capricorn-runner keys set anthropic'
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

/**
 * Cérebro da Capri no Mastra. A chave da Anthropic vem só do keychain (`keys.get('anthropic')`).
 *
 * Mapeia o `fullStream` do Mastra: `text-delta` → `text`; `data-claude-tool` → `tool`; `finish` → `done`.
 * No `done`: `sessionId` é o do último `claude_code` desta resposta; `costUsd` soma só o custo do Claude
 * Code (o do modelo do Mastra não é calculável aqui); os tokens somam os do Mastra e os do Claude Code.
 * Os `data-claude-delta` não viram texto do chat: a Capri resume o que o Claude Code leu na própria resposta.
 */
export class MastraAgentBrain implements AgentBrainPort {
  constructor(
    private readonly claude: ClaudeCodePort,
    private readonly keys: KeyVaultPort,
    private readonly createModel: (apiKey: string) => CapriModel,
  ) {}

  async *reply(input: AgentReplyInput): AsyncIterable<BrainChunk> {
    let apiKey: string | undefined
    try {
      apiKey = await this.keys.get('anthropic')
    } catch (error) {
      // ex.: keychain do macOS bloqueado ou acesso negado
      yield emptyDone(failure(error))
      return
    }
    if (!apiKey) {
      yield emptyDone(ANTHROPIC_KEY_REQUIRED)
      return
    }

    let stream
    try {
      const agent = createCapriAgent({
        model: this.createModel(apiKey),
        tools: {
          claude_code: createClaudeCodeTool(
            this.claude,
            input.cwd,
            input.signal,
          ),
        },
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
        { abortSignal: input.signal },
      )
    } catch (error) {
      yield emptyDone(failure(error))
      return
    }

    let text = ''
    let error: string | undefined
    let sessionId: string | undefined
    let costUsd = 0
    let inputTokens = 0
    let outputTokens = 0

    try {
      for await (const chunk of stream.fullStream) {
        switch (chunk.type) {
          case 'text-delta':
            text += chunk.payload.text
            yield { kind: 'text', text: chunk.payload.text }
            break
          case 'data-claude-tool': {
            const data = (chunk as { data: ClaudeToolChunkData }).data
            yield { kind: 'tool', name: data.name, summary: data.summary }
            break
          }
          case 'data-claude-result': {
            const data = (chunk as { data: ClaudeResultChunkData }).data
            sessionId = data.sessionId
            costUsd += data.costUsd
            inputTokens += data.inputTokens
            outputTokens += data.outputTokens
            break
          }
          case 'error':
            error = failure(chunk.payload.error)
            break
          case 'abort':
            error = REPLY_CANCELLED
            break
          case 'finish':
            inputTokens += chunk.payload.output.usage.inputTokens ?? 0
            outputTokens += chunk.payload.output.usage.outputTokens ?? 0
            break
        }
      }
    } catch (caught) {
      // o stream do Mastra não deveria lançar, mas `done` precisa sair sempre, uma vez só
      error = input.signal.aborted ? REPLY_CANCELLED : failure(caught)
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
