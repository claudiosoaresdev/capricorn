import { z } from 'zod'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import type { ClaudeCodePermission } from '../../../application/ports/outbound/agent-brain.port.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import { summarizeClaudeToolUse } from '../../../domain/claude-tool-summary.js'

/** As ferramentas de leitura, liberadas sem perguntar quando `READ` é `allow`. */
export const CLAUDE_READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'] as const

/** O que a tool conta, ao vivo, para quem montou a resposta (o cérebro). */
export type ClaudeToolEvent =
  /** O Claude Code começou (`init`): a sessão já existe, mesmo que a execução seja cancelada antes do fim. */
  | { kind: 'session'; sessionId: string }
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
 * `mcp__capricorn__claude_code`. Roda o Claude Code na pasta do projeto, no modelo de trabalho do agente
 * (`model`, alias do CLI vindo de `brief.workModelId`), e devolve o texto final. Com `permission`, ele pode
 * ler, editar e rodar comandos e pergunta ao MCP local de permissões o que não está liberado (a leitura é
 * liberada de cara quando `READ` é `allow`); sem `permission`, só lê.
 *
 * Como a tool roda dentro do transporte MCP, fora do loop do Mastra, o progresso não passa pelo `writer` do
 * Mastra: vai para `emit`, que o cérebro junta ao stream do modelo. Para o `claude` quando a resposta é
 * cancelada (`signal`) ou quando a chamada MCP é abortada. `resumeSessionId` (retomar uma tarefa pausada) vai só
 * na primeira chamada desta execução; as seguintes começam sessão nova.
 */
export const createClaudeCodeTool = (
  claude: ClaudeCodePort,
  cwd: string,
  model: string,
  signal: AbortSignal,
  emit: (event: ClaudeToolEvent) => void,
  permission: ClaudeCodePermission | null = null,
  resumeSessionId: string | null = null,
  projectPath: string = cwd,
) => {
  let resume = resumeSessionId
  return {
    description:
      permission === null
        ? 'Usa o Claude Code para ler o projeto (arquivos, buscas e padrões de arquivos). Passe em `prompt` o que precisa descobrir; a resposta traz o que ele encontrou e de quais arquivos.'
        : 'Usa o Claude Code no projeto: ler arquivos, buscar, editar e rodar comandos, conforme as permissões do projeto (o que precisa de você espera a Sua vez). Passe em `prompt` o que precisa ser feito ou descoberto; a resposta traz o que ele fez ou encontrou e em quais arquivos.',
    inputSchema,
    execute: async (
      { prompt }: z.infer<typeof inputSchema>,
      options: ClaudeToolCallOptions = {},
    ): Promise<string> => {
      let text = ''
      const resumeThis = resume
      resume = null
      for await (const event of claude.run({
        prompt,
        cwd,
        projectPath,
        model,
        ...(resumeThis === null ? {} : { resumeSessionId: resumeThis }),
        allowedTools:
          permission === null || permission.levels.READ === 'allow'
            ? CLAUDE_READ_ONLY_TOOLS
            : [],
        permission:
          permission === null
            ? null
            : {
                ...permission.session,
                denyReads: permission.levels.READ === 'deny',
                denyCommands: permission.levels.RUN_COMMAND === 'deny',
              },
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
            emit({ kind: 'session', sessionId: event.sessionId })
            break
          case 'tool-result':
            break
        }
      }
      return text
    },
  }
}

export type ClaudeCodeTool = ReturnType<typeof createClaudeCodeTool>
