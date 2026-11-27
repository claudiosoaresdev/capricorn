'use client'

import { useEffect, useReducer, useRef } from 'react'

import type { ChatKey } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import { type SseEvent, SseHttpError } from '@/lib/sse'
import { streamRunEvents } from '@/services/chat.service'

import { chatMessagesKey } from './use-chat'

export type RunTool = { name: string; summary: string }

/**
 * `idle`: nada aconteceu ainda (sem execução, ou na fila esperando o
 * computador); `running`: o runner começou; os demais são o fim.
 */
export type RunStreamStatus =
  'idle' | 'running' | 'completed' | 'failed' | 'cancelled'

export type RunStream = {
  text: string
  tools: RunTool[]
  status: RunStreamStatus
  error?: string
}

type Finished = {
  status: 'completed' | 'failed' | 'cancelled'
  text: string
  error?: string
}

type Action =
  | { type: 'reset' }
  | { type: 'started' }
  | { type: 'delta'; text: string }
  | { type: 'tool'; tool: RunTool }
  | { type: 'finished'; finished: Finished }
  | { type: 'lost' }

const idle: RunStream = { text: '', tools: [], status: 'idle' }

function reduce(state: RunStream, action: Action): RunStream {
  switch (action.type) {
    case 'reset':
      return idle
    case 'started':
      // começo, ou recomeço (o runner caiu e rodou de novo): o que veio antes sai
      return { ...idle, status: 'running' }
    case 'delta':
      return { ...state, status: 'running', text: state.text + action.text }
    case 'tool':
      return {
        ...state,
        status: 'running',
        tools: [...state.tools, action.tool],
      }
    case 'finished': {
      const { status, text, error } = action.finished
      const next: RunStream = {
        ...state,
        status,
        // o texto final vale mais que a soma dos pedaços; vazio, fica o que chegou
        text: text === '' ? state.text : text,
      }
      return error === undefined ? next : { ...next, error }
    }
    case 'lost':
      return { ...state, status: 'failed' }
  }
}

const FINISHED = new Set(['completed', 'failed', 'cancelled'])

function parse(data: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(data)
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Evento do SSE → ação; `null` para o que não se reconhece. */
function toAction(type: string, data: string): Action | null {
  const payload = parse(data)
  if (!payload) return null
  if (type === 'run.started') return { type: 'started' }
  if (type === 'run.delta' && typeof payload.text === 'string') {
    return { type: 'delta', text: payload.text }
  }
  if (
    type === 'run.tool' &&
    typeof payload.name === 'string' &&
    typeof payload.summary === 'string'
  ) {
    return {
      type: 'tool',
      tool: { name: payload.name, summary: payload.summary },
    }
  }
  if (
    type === 'run.finished' &&
    typeof payload.status === 'string' &&
    FINISHED.has(payload.status)
  ) {
    return {
      type: 'finished',
      finished: {
        status: payload.status as Finished['status'],
        text: typeof payload.text === 'string' ? payload.text : '',
        ...(typeof payload.error === 'string' ? { error: payload.error } : {}),
      },
    }
  }
  return null
}

/** Espera entre reconexões: 250 ms dobrando a cada falha seguida, até 8 s. */
export const retryDelay = (attempt: number) =>
  Math.min(250 * 2 ** attempt, 8000)

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Acompanha uma execução do agente pelo SSE: junta os `run.delta`, as linhas
 * de ferramenta (`run.tool`) e o fim (`run.finished`). Se a conexão cair,
 * reconecta com `after=<último seq>` (espera crescente, limitada, também
 * quando fecha sem entregar nada); um `run.started` depois de outros eventos é
 * um recomeço (o runner caiu e rodou de novo): zera o texto e o seq. Para no
 * `run.finished` e aborta ao desmontar ou trocar de execução. No começo e no
 * fim recarrega as mensagens do chat (a resposta gravada substitui o texto ao
 * vivo). `onFinished` recebe o estado final.
 */
export function useRunStream(
  chat: ChatKey | undefined,
  runId: string | undefined,
  onFinished: (runId: string, run: RunStream) => void,
): RunStream {
  const [state, dispatch] = useReducer(reduce, idle)
  const onFinishedRef = useRef(onFinished)
  useEffect(() => {
    onFinishedRef.current = onFinished
  })

  const companyId = chat?.companyId
  const projectId = chat?.projectId
  const agentId = chat?.agentId

  useEffect(() => {
    dispatch({ type: 'reset' })
    if (!companyId || !projectId || !agentId || !runId) return
    const key = { companyId, projectId, agentId }
    const controller = new AbortController()
    const { signal } = controller
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: chatMessagesKey(key) })

    async function follow(id: string) {
      let after = -1
      let attempt = 0
      // espelho do estado (o render vem depois)
      let now = idle
      // esta tentativa entregou algum evento novo?
      let delivered = false
      const onEvent = (event: SseEvent) => {
        const seq = Number(event.id)
        // recomeço: o seq volta a contar do 0
        if (event.type === 'run.started') after = -1
        // sem id, ou repetido numa reconexão (já aplicado)
        if (!Number.isInteger(seq) || seq <= after) return
        after = seq
        attempt = 0
        delivered = true
        const action = toAction(event.type, event.data)
        if (!action) return
        now = reduce(now, action)
        dispatch(action)
        if (action.type === 'started') refresh()
        if (action.type === 'finished') {
          refresh()
          onFinishedRef.current(id, now)
          // acabou: não espera o servidor fechar
          controller.abort()
        }
      }
      while (!signal.aborted) {
        delivered = false
        let failed = false
        try {
          await streamRunEvents({ ...key, runId: id, after, signal }, onEvent)
        } catch (error) {
          if (signal.aborted) return
          if (error instanceof SseHttpError && error.status < 500) {
            // execução que não existe (ou sem acesso): não adianta insistir
            dispatch({ type: 'lost' })
            return
          }
          failed = true
        }
        // falhou, ou fechou sem nada novo: espera mais na próxima
        if (failed || !delivered) attempt++
        await sleep(retryDelay(attempt), signal)
      }
    }

    void follow(runId)
    return () => controller.abort()
  }, [companyId, projectId, agentId, runId])

  return state
}
