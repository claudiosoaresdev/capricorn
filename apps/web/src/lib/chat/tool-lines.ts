import type { RunTool } from '@/hooks/use-run-stream'

/** Como a linha de ferramenta aparece: comum, esperando a Sua vez, ou decidida. */
export type ToolLineKind = 'plain' | 'waiting' | 'allowed' | 'denied'

export type ToolLine =
  | { kind: 'plain'; summary: string }
  | { kind: 'waiting' | 'allowed'; summary: string }
  /** `reason`: o motivo da recusa, quando houve. */
  | { kind: 'denied'; summary: string; reason?: string }

const PREFIXES = [
  ['Esperando a Sua vez · ', 'waiting'],
  ['Liberado · ', 'allowed'],
  ['Recusado · ', 'denied'],
] as const

const REASON_SEPARATOR = ' — '

/** "Liberado · Rodando git push" → `allowed` + "Rodando git push". */
function parseTool({ summary }: RunTool): ToolLine {
  for (const [prefix, kind] of PREFIXES) {
    if (!summary.startsWith(prefix)) continue
    const rest = summary.slice(prefix.length)
    if (kind !== 'denied') return { kind, summary: rest }
    // o comando pode ter " — ": o motivo é o que vem depois do ÚLTIMO
    const cut = rest.lastIndexOf(REASON_SEPARATOR)
    if (cut === -1) return { kind, summary: rest }
    return {
      kind,
      summary: rest.slice(0, cut),
      reason: rest.slice(cut + REASON_SEPARATOR.length),
    }
  }
  return { kind: 'plain', summary }
}

/** Índice da espera mais recente com esse resumo; nenhuma → -1. */
function lastWaiting(lines: ToolLine[], summary: string): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!
    if (line.kind === 'waiting' && line.summary === summary) return i
  }
  return -1
}

/**
 * As linhas de ferramenta como o chat as mostra, uma por pedido: a linha
 * comum logo antes da espera, com o mesmo resumo, some (era a mesma ação), e
 * a decisão (Liberado/Recusado) toma o lugar da espera mais recente com o
 * mesmo resumo (com pedidos em paralelo, ela não é necessariamente a última).
 * Sem espera, a recusa imediata também toma o lugar da linha comum anterior.
 */
export function toToolLines(tools: RunTool[]): ToolLine[] {
  const lines: ToolLine[] = []
  for (const tool of tools) {
    const line = parseTool(tool)
    if (line.kind === 'waiting') {
      const last = lines[lines.length - 1]
      if (last?.kind === 'plain' && last.summary === line.summary) lines.pop()
    } else if (line.kind === 'allowed' || line.kind === 'denied') {
      const wait = lastWaiting(lines, line.summary)
      if (wait !== -1) {
        lines[wait] = line
        continue
      }
      // recusa imediata (sem espera): a linha comum logo antes, do mesmo resumo, era a mesma ação
      const last = lines[lines.length - 1]
      if (
        line.kind === 'denied' &&
        last?.kind === 'plain' &&
        last.summary === line.summary
      ) {
        lines.pop()
      }
    }
    lines.push(line)
  }
  return lines
}
