import { createTool } from '@mastra/core/tools'
import { z } from 'zod'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import { summarizeClaudeToolUse } from '../../../domain/claude-tool-summary.js'

/** Neste marco o Claude Code só lê o projeto (`--permission-mode dontAsk`). */
export const CLAUDE_READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'] as const

/** Chunks `data-*` que a tool escreve no stream do agente (via `writer.custom`). */
export interface ClaudeToolChunkData {
  name: string
  summary: string
}
export interface ClaudeDeltaChunkData {
  text: string
}
export interface ClaudeResultChunkData {
  sessionId: string
  costUsd: number
  inputTokens: number
  outputTokens: number
}

/**
 * Tool `claude_code` do Mastra: roda o Claude Code (só leitura) na pasta do projeto e devolve o texto
 * final ao modelo. Enquanto roda, escreve no stream do agente:
 * - `data-claude-tool` a cada ferramenta usada (com resumo pt-BR);
 * - `data-claude-delta` a cada pedaço de texto do Claude Code;
 * - `data-claude-result` com sessão, custo e tokens, mesmo quando o Claude Code termina com erro.
 * Os chunks são `transient`: vão para o stream ao vivo, não para a memória.
 */
export const createClaudeCodeTool = (
  claude: ClaudeCodePort,
  cwd: string,
  signal: AbortSignal,
) =>
  createTool({
    id: 'claude_code',
    description:
      'Usa o Claude Code para ler o projeto (arquivos, buscas e padrões de arquivos). Passe em `prompt` o que precisa descobrir; a resposta traz o que ele encontrou e de quais arquivos.',
    inputSchema: z.object({ prompt: z.string() }),
    outputSchema: z.object({ text: z.string(), sessionId: z.string() }),
    execute: async ({ prompt }, context) => {
      const writer = context.writer
      let sessionId = ''
      let text = ''

      for await (const event of claude.run({
        prompt,
        cwd,
        allowedTools: CLAUDE_READ_ONLY_TOOLS,
        signal,
      })) {
        switch (event.kind) {
          case 'init':
            sessionId = event.sessionId
            break
          case 'tool-use':
            await writer?.custom({
              type: 'data-claude-tool',
              data: {
                name: event.name,
                summary: summarizeClaudeToolUse(event.name, event.input, cwd),
              } satisfies ClaudeToolChunkData,
              transient: true,
            })
            break
          case 'text-delta':
            await writer?.custom({
              type: 'data-claude-delta',
              data: { text: event.text } satisfies ClaudeDeltaChunkData,
              transient: true,
            })
            break
          case 'result':
            sessionId = event.sessionId
            text = event.text
            await writer?.custom({
              type: 'data-claude-result',
              data: {
                sessionId: event.sessionId,
                costUsd: event.costUsd,
                inputTokens: event.inputTokens,
                outputTokens: event.outputTokens,
              } satisfies ClaudeResultChunkData,
              transient: true,
            })
            if (!event.ok) throw new ClaudeRunError(event.text)
            break
          case 'tool-result':
            break
        }
      }

      return { text, sessionId }
    },
  })
