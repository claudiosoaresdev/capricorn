import type { ClaudeEvent } from '@capricorn/agents'

/** Como o `claude -p` pergunta permissão: a tool do servidor MCP local desta execução. */
export interface ClaudePermission {
  /** JSON do `--mcp-config`. */
  readonly mcpConfig: string
  /** Tool do `--permission-prompt-tool`. */
  readonly toolName: string
}

export interface ClaudeRunRequest {
  readonly prompt: string
  readonly cwd: string
  readonly model?: string | undefined
  readonly resumeSessionId?: string | undefined
  /** Ferramentas liberadas sem perguntar (`--allowedTools`). */
  readonly allowedTools: readonly string[]
  /**
   * Com `permission`, o Claude Code pode ler, editar e rodar comandos e pergunta à tool o que não está
   * liberado (`--permission-mode manual`). `null`: só as `allowedTools`, o resto negado sem perguntar.
   */
  readonly permission: ClaudePermission | null
  readonly signal: AbortSignal
}

/** Executa o Claude Code em stream. Aborta pelo `signal`; o iterator termina sem lançar. */
export interface ClaudeCodePort {
  run(req: ClaudeRunRequest): AsyncIterable<ClaudeEvent>
}

export interface ClaudeAuthPort {
  isLoggedIn(): Promise<boolean>
}
