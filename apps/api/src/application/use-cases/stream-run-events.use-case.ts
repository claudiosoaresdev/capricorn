import type { RunEvent } from '@capricorn/agents'
import type { RunEventRepository, RunStatusName } from '@capricorn/database'

import type { RunHub } from '../services/run-hub.js'
import {
  type AgentChatInput,
  findOwnRun,
  type OwnRunDeps,
} from './agent-chat-access.js'

export type RunEventPayload = RunEvent['payload']

/** Para onde vão os eventos (no HTTP, a resposta SSE). */
export interface RunEventSink {
  send(event: RunEventPayload): void
  /** Chamado uma vez, depois do `run.finished` (ou com a execução já terminada). */
  end(): void
}

export interface StreamRunEventsDeps extends OwnRunDeps {
  readonly runEvents: Pick<RunEventRepository, 'listAfter'>
  readonly hub: Pick<RunHub, 'subscribe'>
}

const ACTIVE: readonly (RunStatusName | undefined)[] = ['queued', 'running']

/**
 * Eventos de uma execução para quem acompanha o chat: os gravados com `seq > after` e depois
 * os ao vivo, até o `run.finished`.
 *
 * - Assina o `RunHub` antes de ler o banco (o que chegar no meio não se perde) e guarda os ao
 *   vivo até o replay acabar; cada `seq` sai uma vez só, em ordem crescente.
 * - O replay para no primeiro `run.finished` (pode haver outro gravado, de um fim que perdeu).
 * - Execução já terminada sem nada novo: termina logo depois do replay.
 * - Um `run.started` com `id` novo (o runner caiu e recomeçou do seq 0) zera o `seq`
 *   acompanhado: o cliente recebe o recomeço e zera o que montou.
 *
 * Devolve o `stop` para quando o cliente sai antes do fim.
 */
export class StreamRunEvents {
  constructor(private readonly deps: StreamRunEventsDeps) {}

  async execute(
    input: AgentChatInput & { readonly runId: string; readonly after: number },
    sink: RunEventSink,
  ): Promise<() => void> {
    const run = await findOwnRun(this.deps, input)
    let last = input.after
    let done = false
    // `id` do envelope do último `run.started`: um outro é recomeço (o runner caiu e rodou
    // de novo do seq 0) e o acompanhamento de seq volta a zero
    let startedId: string | undefined
    let held: { id: string; payload: RunEventPayload }[] | null = []

    const stop = () => {
      done = true
      unsubscribe()
    }
    const deliver = (id: string, event: RunEventPayload) => {
      if (event.type === 'run.started' && id !== startedId) {
        last = -1
        startedId = id
      }
      if (done || event.seq <= last) return
      last = event.seq
      sink.send(event)
      if (event.type === 'run.finished') {
        stop()
        sink.end()
      }
    }
    const replay = async () => {
      for (const stored of await this.deps.runEvents.listAfter(run.id, last)) {
        deliver(stored.id, stored.payload as RunEventPayload)
      }
    }
    const unsubscribe = this.deps.hub.subscribe(run.id, (event) => {
      const payload = event.payload as RunEventPayload
      if (held) held.push({ id: event.id, payload })
      else deliver(event.id, payload)
    })

    try {
      await replay()
      if (!done) {
        const current = await this.deps.runs.findById(run.id)
        if (!ACTIVE.includes(current?.status)) {
          // terminou entre o replay e agora: o `run.finished` já está gravado
          await replay()
          if (!done) {
            stop()
            sink.end()
          }
        }
      }
    } catch (error) {
      stop()
      throw error
    }
    const pending = held
    held = null
    for (const { id, payload } of pending) deliver(id, payload)
    return stop
  }
}
