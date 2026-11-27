import type { RunStream, RunTool } from '@/hooks/use-run-stream'
import type { ChatMessage } from '@/lib/api/types'

/** Erro do runner quando o `claude` do computador não está logado. */
export const CLAUDE_LOGIN_REQUIRED = 'Faça login no Claude Code pelo terminal'

/** Textos gravados quando a execução foi parada sem nada ter chegado. */
const CANCELLED_TEXTS = ['Execução cancelada.', 'Resposta cancelada']

/** Como uma execução terminou (ou está): o que a tela precisa saber. */
export type RunOutcome = {
  status: RunStream['status']
  text: string
  error?: string
}

/** O fim de uma execução visto ao vivo nesta sessão. */
export type FinishedRun = {
  status: 'completed' | 'failed' | 'cancelled'
  error?: string
  tools: RunTool[]
}

export type AgentReply =
  | { kind: 'text'; text: string }
  | { kind: 'stopped'; text: string }
  | { kind: 'login'; text: string }
  | { kind: 'error'; text: string; error?: string }

/** Qual bloco mostrar para a resposta do agente. */
export function describeReply({ status, text, error }: RunOutcome): AgentReply {
  if (status === 'cancelled') return { kind: 'stopped', text }
  if (status !== 'failed') return { kind: 'text', text }
  if (error === CLAUDE_LOGIN_REQUIRED) return { kind: 'login', text }
  return { kind: 'error', text, error }
}

/**
 * A resposta gravada (`role: agent`) como desfecho. A API grava `failed` para
 * falha e para "Parar", com o erro no lugar do texto quando nada chegou; o
 * fim visto ao vivo (`finished`) desfaz a ambiguidade.
 */
export function messageOutcome(
  message: ChatMessage,
  finished?: FinishedRun,
): RunOutcome {
  if (message.status !== 'failed') {
    return { status: 'completed', text: message.text }
  }
  const text = CANCELLED_TEXTS.includes(message.text) ? '' : message.text
  if (finished) {
    return {
      status: finished.status,
      text: text === finished.error ? '' : text,
      error: finished.error,
    }
  }
  if (text !== message.text) return { status: 'cancelled', text: '' }
  return { status: 'failed', text: '', error: message.text }
}

/** "Lendo src/app.ts" → verbo "Lendo" e alvo "src/app.ts" (o alvo vai em mono). */
export function toolLabel(summary: string): { verb: string; target: string } {
  const space = summary.indexOf(' ')
  if (space === -1) return { verb: summary, target: '' }
  return { verb: summary.slice(0, space), target: summary.slice(space + 1) }
}
