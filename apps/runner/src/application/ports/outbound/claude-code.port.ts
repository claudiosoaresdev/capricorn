import type { ClaudeEvent } from '@capricorn/agents'

/** Como o `claude -p` pergunta permissão: a tool do servidor MCP local desta execução. */
export interface ClaudePermission {
  /** JSON do `--mcp-config`. */
  readonly mcpConfig: string
  /** Tool do `--permission-prompt-tool`. */
  readonly toolName: string
}

/** A permissão de uma execução do `claude -p`. */
export interface ClaudeRunPermission extends ClaudePermission {
  /**
   * `READ` em `deny`: toda leitura de arquivo é negada (`Read(**)`), também pelo Bash (o CLI aplica
   * as regras `Read` às leituras do Bash, que de outro jeito passariam sem perguntar).
   */
  readonly denyReads: boolean
  /**
   * `RUN_COMMAND` em `deny`: todo Bash é negado (`--disallowedTools Bash`), também o só-leitura que o
   * CLI liberaria sozinho sem consultar a tool.
   */
  readonly denyCommands: boolean
}

export interface ClaudeRunRequest {
  readonly prompt: string
  readonly cwd: string
  /**
   * Pasta do projeto do usuário, quando o `cwd` é outra (a worktree do plano): as regras do `.env`
   * valem também lá, pelo caminho absoluto.
   */
  readonly projectPath?: string | undefined
  readonly model?: string | undefined
  readonly resumeSessionId?: string | undefined
  /** Ferramentas liberadas sem perguntar (`--allowedTools`). */
  readonly allowedTools: readonly string[]
  /**
   * Com `permission`, o Claude Code pode ler, editar e rodar comandos e pergunta à tool o que não está
   * liberado (`--permission-mode manual`). `null`: só as `allowedTools`, o resto negado sem perguntar.
   */
  readonly permission: ClaudeRunPermission | null
  readonly signal: AbortSignal
}

/** Executa o Claude Code em stream. Aborta pelo `signal`; o iterator termina sem lançar. */
export interface ClaudeCodePort {
  run(req: ClaudeRunRequest): AsyncIterable<ClaudeEvent>
}

export interface ClaudeAuthPort {
  isLoggedIn(): Promise<boolean>
}
