import type { AgentPermissions, PermissionRequest } from '@capricorn/agents'

/** Uma linha do stream de ferramentas (`run.tool`). */
export interface PermissionToolLine {
  readonly name: string
  readonly summary: string
}

export interface PermissionServerRun {
  readonly runId: string
  readonly agentId: string
  /** Pasta do projeto: os resumos mostram o arquivo relativo a ela. */
  readonly cwd: string
  readonly permissions: AgentPermissions
  /** Abre o pedido no Sua vez (o runner manda `approval.requested`). */
  readonly onAsk: (req: PermissionRequest) => void
  /** Linha do stream de ferramentas: `Esperando a Sua vez · <resumo>`. */
  readonly onWaiting: (line: PermissionToolLine) => void
  /**
   * Linha do stream de ferramentas depois da decisão da Sua vez: `Liberado · <resumo>` ou
   * `Recusado · <resumo>` (com ` — <motivo>` quando há motivo). Não sai quando a espera acaba
   * por cancelar, desligar ou fechar a execução.
   */
  readonly onDecided: (line: PermissionToolLine) => void
  readonly signal: AbortSignal
}

export interface PermissionServerSession {
  /** JSON do `--mcp-config` do `claude -p`. */
  readonly mcpConfig: string
  /** Nome da tool do `--permission-prompt-tool`. */
  readonly toolName: string
  /** Tira o token da execução e recusa o que ainda espera. Nada mais sai desta execução. */
  close(): Promise<void>
}

/** Servidor MCP local que decide as permissões do Claude Code de cada execução. */
export interface PermissionServerPort {
  /** Uma vez por execução. */
  open(run: PermissionServerRun): Promise<PermissionServerSession>
  /** Fecha o servidor (o runner está desligando). */
  stop(): Promise<void>
}
