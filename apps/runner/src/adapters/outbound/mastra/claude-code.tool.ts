import { z } from 'zod'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import { summarizeClaudeToolUse } from '../../../domain/claude-tool-summary.js'

/** Neste marco o Claude Code só lê o projeto (`--permission-mode dontAsk`). */
export const CLAUDE_READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'] as const

/** O que a tool conta, ao vivo, para quem montou a resposta (o cérebro). */
export type ClaudeToolEvent =
  /** Ferramenta usada pelo Claude Code, com resumo pt-BR. */
  | { kind: 'tool'; name: string; summary: string }
  /** Pedaço de texto do Claude Code. */
  | { kind: 'delta'; text: string }
  /** Fim do Claude Code: sessão, custo e tokens (vem mesmo quando ele termina com erro). */
  | {
      kind: 'result'
      sessionId: string
      costUsd: number
      inputTokens: number
      outputTokens: number
    }

/** Opções que a ponte MCP do provider passa ao `execute`. */
export interface ClaudeToolCallOptions {
  readonly abortSignal?: AbortSignal
}

const inputSchema = z.object({ prompt: z.string() })

/**
 * Tool `claude_code` no formato de tool do AI SDK (`description`, `inputSchema` zod, `execute`), para a ponte
 * MCP do `ai-sdk-provider-claude-code` (`createAiSdkMcpServer`): o CLI do cérebro a chama como
 * `mcp__capricorn__claude_code`. Roda o Claude Code (só leitura) na pasta do projeto, no modelo de trabalho do
 * agente (`model`, alias do CLI vindo de `brief.workModelId`), e devolve o texto final.
 *
 * Como a tool roda dentro do transporte MCP, fora do loop do Mastra, o progresso não passa pelo `writer` do
 * Mastra: vai para `emit`, que o cérebro junta ao stream do modelo. Para o `claude` quando a resposta é
 * cancelada (`signal`) ou quando a chamada MCP é abortada.
 */
export const createClaudeCodeTool = (
  claude: ClaudeCodePort,
  cwd: string,
  model: string,
  signal: AbortSignal,
  emit: (event: ClaudeToolEvent) => void,
) => ({
  description:
    'Usa o Claude Code para ler o projeto (arquivos, buscas e padrões de arquivos). Passe em `prompt` o que precisa descobrir; a resposta traz o que ele encontrou e de quais arquivos.',
  inputSchema,
  execute: async (
    { prompt }: z.infer<typeof inputSchema>,
    options: ClaudeToolCallOptions = {},
  ): Promise<string> => {
    let text = ''
    for await (const event of claude.run({
      prompt,
      cwd,
      model,
      allowedTools: CLAUDE_READ_ONLY_TOOLS,
      signal: options.abortSignal
        ? AbortSignal.any([signal, options.abortSignal])
        : signal,
    })) {
      switch (event.kind) {
        case 'tool-use':
          emit({
            kind: 'tool',
            name: event.name,
            summary: summarizeClaudeToolUse(event.name, event.input, cwd),
          })
          break
        case 'text-delta':
          emit({ kind: 'delta', text: event.text })
          break
        case 'result':
          text = event.text
          emit({
            kind: 'result',
            sessionId: event.sessionId,
            costUsd: event.costUsd,
            inputTokens: event.inputTokens,
            outputTokens: event.outputTokens,
          })
          if (!event.ok) throw new ClaudeRunError(event.text)
          break
        case 'init':
        case 'tool-result':
          break
      }
    }
    return text
  },
})

export type ClaudeCodeTool = ReturnType<typeof createClaudeCodeTool>
