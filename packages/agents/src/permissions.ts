import { z } from 'zod'

import { PERMISSION_LEVELS } from './projects.ts'

/** As ações do fluxo real que passam pela matriz de permissões do projeto. */
export const FLOW_ACTIONS = [
  'READ',
  'EDIT',
  'RUN_COMMAND',
  'PUSH',
  'MERGE',
] as const
export type FlowAction = (typeof FLOW_ACTIONS)[number]

/** Níveis da matriz do projeto: `allow` (✓), `ask` (!), `deny` (—). */
export type { PermissionLevel } from './projects.ts'

/** O nível de cada ação para o agente, já resolvido pela nuvem (rank + projeto + exceção). */
export const agentPermissionsSchema = z.record(
  z.enum(FLOW_ACTIONS),
  z.enum(PERMISSION_LEVELS),
)
export type AgentPermissions = z.infer<typeof agentPermissionsSchema>

export const PERMISSION_DENIED_MESSAGE = 'Sem permissão neste projeto.'
export const APPROVAL_EXPIRED_MESSAGE = 'O pedido expirou.'
export const RUNNER_GONE_MESSAGE =
  'O computador desligou enquanto esperava a Sua vez.'

/** Pedido de permissão que o runner abre no Sua vez quando o CLI consulta a tool. */
export const permissionRequestSchema = z.object({
  requestKey: z.string().uuid(),
  action: z.enum(FLOW_ACTIONS),
  toolName: z.string().max(64),
  command: z.string().max(2000).nullable(),
  path: z.string().max(1024).nullable(),
})
export type PermissionRequest = z.infer<typeof permissionRequestSchema>

/** `MCP_TOOL_TIMEOUT` do `claude -p` (25 h): a tool de permissão espera a resposta da pessoa. */
export const CLAUDE_MCP_TOOL_TIMEOUT_MS = 90_000_000

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS'])
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

function bashAction(input: unknown): FlowAction {
  const command =
    typeof input === 'object' && input !== null && 'command' in input
      ? input.command
      : undefined
  if (typeof command !== 'string') return 'RUN_COMMAND'
  // Varre a string inteira de propósito e classifica POR CIMA (lado seguro): `git log --grep push`
  // vira PUSH e palavras entre aspas contam. Cobre também interpretadores aninhados
  // (`bash -c "git push"`, `xargs git push`, `$(git push)`), caminhos (`/usr/bin/git`),
  // opções entre as palavras (`git -C x push`) e qualquer espaço ou quebra de linha.
  if (
    /\bgit\b[\s\S]*\bmerge\b/.test(command) ||
    /\bgh\b[\s\S]*\bpr\b[\s\S]*\bmerge\b/.test(command)
  ) {
    return 'MERGE'
  }
  if (/\bgit\b[\s\S]*\bpush\b/.test(command)) return 'PUSH'
  return 'RUN_COMMAND'
}

/**
 * A ação do fluxo que uma tool do Claude Code representa. `null` = tool fora do mapa (recusa).
 * No Bash vale a mais alta entre os trechos do comando: MERGE > PUSH > RUN_COMMAND.
 */
export function actionForTool(
  toolName: string,
  input: unknown,
): FlowAction | null {
  if (READ_TOOLS.has(toolName)) return 'READ'
  if (EDIT_TOOLS.has(toolName)) return 'EDIT'
  if (toolName === 'Bash') return bashAction(input)
  return null
}
