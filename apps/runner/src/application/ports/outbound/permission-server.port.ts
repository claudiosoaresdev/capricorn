import type { AgentPermissions, PermissionRequest } from '@capricorn/agents'

export interface PermissionServerRun {
  readonly runId: string
  readonly agentId: string
  readonly permissions: AgentPermissions
  /** Abre o pedido no Sua vez (o runner manda `approval.requested`). */
  readonly onAsk: (req: PermissionRequest) => void
  /** Linha do stream de ferramentas: `Esperando a Sua vez · <resumo>`. */
  readonly onWaiting: (summary: string) => void
  readonly signal: AbortSignal
}

export interface PermissionServerSession {
  /** JSON do `--mcp-config` do `claude -p`. */
  readonly mcpConfig: string
  /** Nome da tool do `--permission-prompt-tool`. */
  readonly toolName: string
  /** Tira o token da execução e recusa o que ainda espera. */
  close(): Promise<void>
}

/** Servidor MCP local que decide as permissões do Claude Code de cada execução. */
export interface PermissionServerPort {
  open(run: PermissionServerRun): Promise<PermissionServerSession>
}
