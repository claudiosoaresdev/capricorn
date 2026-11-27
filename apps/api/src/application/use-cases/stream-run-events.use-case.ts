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
    let held: RunEventPayload[] | null = []

    const stop = () => {
      done = true
      unsubscribe()
    }
    const deliver = (event: RunEventPayload) => {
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
        deliver(stored.payload as RunEventPayload)
      }
    }
    const unsubscribe = this.deps.hub.subscribe(run.id, (event) => {
      const payload = event.payload as RunEventPayload
      if (held) held.push(payload)
      else deliver(payload)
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
    for (const event of pending) deliver(event)
    return stop
  }
}
