import { api, ensureAccessToken, refreshAccessToken } from '@/lib/api/client'
import type { ChatHistory, ChatKey, SentChatMessage } from '@/lib/api/types'
import { readSse, type SseEvent, SseHttpError } from '@/lib/sse'

/** Chat com um agente: `/companies/:c/projects/:p/agents/:a/…` (apps/api). */

const chatPath = ({ companyId, projectId, agentId }: ChatKey) =>
  `/companies/${encodeURIComponent(companyId)}/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}`

const runPath = (chat: ChatKey, runId: string) =>
  `${chatPath(chat)}/runs/${encodeURIComponent(runId)}`

/** As últimas 50 mensagens e o estado do computador do projeto. */
export async function listChatMessages(chat: ChatKey): Promise<ChatHistory> {
  return (
    await api.get<ChatHistory>(`${chatPath(chat)}/messages`, {
      params: { limit: 50 },
    })
  ).data
}

/** Manda uma mensagem (202 mesmo com o computador desligado: fica na fila). */
export async function sendChatMessage(
  input: ChatKey & { text: string },
): Promise<SentChatMessage> {
  const { text, ...chat } = input
  return (
    await api.post<SentChatMessage>(`${chatPath(chat)}/messages`, { text })
  ).data
}

/** Para a execução (o que já chegou fica). */
export async function cancelRun(input: ChatKey & { runId: string }) {
  const { runId, ...chat } = input
  await api.post(`${runPath(chat, runId)}/cancel`)
}

/**
 * Acompanha a execução por SSE (`GET …/runs/:runId/events?after=<seq>`), com
 * o Bearer em memória; um 401 renova o access uma vez e tenta de novo.
 * Termina quando o servidor fecha (depois do `run.finished` ou se a conexão
 * cair) — quem chama decide se reconecta.
 */
export async function streamRunEvents(
  input: ChatKey & { runId: string; after: number; signal: AbortSignal },
  onEvent: (event: SseEvent) => void,
): Promise<void> {
  const { runId, after, signal, ...chat } = input
  const url = `${api.defaults.baseURL ?? ''}${runPath(chat, runId)}/events?after=${after}`
  const open = (token: string | null) =>
    readSse(
      url,
      { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal },
      onEvent,
    )
  try {
    await open(await ensureAccessToken())
  } catch (error) {
    if (!(error instanceof SseHttpError) || error.status !== 401) throw error
    const token = await refreshAccessToken()
    if (!token) throw error
    await open(token)
  }
}
