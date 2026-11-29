/** Execuções ao mesmo tempo no runner inteiro; cada agente tem no máximo uma delas. */
export const MAX_CONCURRENT_RUNS = 3

/** Quantos `runId` terminados o runner lembra (para ignorar um `task.assign` reenviado). */
export const FINISHED_RUNS_LIMIT = 1000

/** Motivo do abort quando o runner desliga com a execução esperando a Sua vez (ela termina `failed`). */
export class RunnerGone extends Error {}

/**
 * Estado compartilhado entre `HandleChatMessage` e `CancelRun`: o `AbortController` de cada
 * execução (pelo `runId`) e as vagas. Uma vaga exige vaga global e o agente livre (uma execução
 * por agente); quem não entra espera numa fila FIFO global, e cada vaga liberada vai para o
 * primeiro da fila cujo agente está livre (pulando quem está com o agente ocupado).
 * Também lembra os `runId` que este processo já terminou (os últimos `FINISHED_RUNS_LIMIT`).
 */
export class RunRegistry {
  private readonly controllers = new Map<string, AbortController>()
  private readonly waiting: { agentId: string; turn: () => void }[] = []
  private readonly busyAgents = new Set<string>()
  private readonly finished = new Set<string>()
  private running = 0

  constructor(
    private readonly limit: number = MAX_CONCURRENT_RUNS,
    private readonly finishedLimit: number = FINISHED_RUNS_LIMIT,
  ) {}

  /** Registra a execução e devolve o controller dela. */
  register(runId: string): AbortController {
    const controller = new AbortController()
    this.controllers.set(runId, controller)
    return controller
  }

  /** A execução terminou: sai do registro e entra na lista das terminadas. */
  unregister(runId: string): void {
    this.controllers.delete(runId)
    this.finished.add(runId)
    if (this.finished.size > this.finishedLimit) {
      this.finished.delete(this.finished.values().next().value as string)
    }
  }

  /** `true` se o `runId` está registrado agora ou já terminou neste processo. */
  known(runId: string): boolean {
    return this.controllers.has(runId) || this.finished.has(runId)
  }

  /** Aborta a execução, rodando ou na fila. Devolve `false` se o `runId` não existe. */
  cancel(runId: string): boolean {
    const controller = this.controllers.get(runId)
    controller?.abort()
    return controller !== undefined
  }

  /**
   * Aborta a execução com {@link RunnerGone}: o runner está desligando e ela esperava a Sua vez.
   * Devolve `false` se o `runId` não existe.
   */
  abandon(runId: string): boolean {
    const controller = this.controllers.get(runId)
    controller?.abort(new RunnerGone())
    return controller !== undefined
  }

  /** Aborta todas (o runner está desligando). */
  cancelAll(): void {
    for (const controller of this.controllers.values()) controller.abort()
  }

  /**
   * Espera uma vaga para o agente. Resolve `true` com a vaga ocupada (chamar `release(agentId)`
   * depois) ou `false` se o `signal` abortou antes (sai da fila sem ocupar vaga).
   */
  acquire(signal: AbortSignal, agentId: string): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false)
    if (this.canEnter(agentId)) {
      this.enter(agentId)
      return Promise.resolve(true)
    }
    return new Promise((resolve) => {
      const entry = {
        agentId,
        turn: () => {
          signal.removeEventListener('abort', leave)
          resolve(true)
        },
      }
      const leave = () => {
        this.waiting.splice(this.waiting.indexOf(entry), 1)
        resolve(false)
      }
      this.waiting.push(entry)
      signal.addEventListener('abort', leave, { once: true })
    })
  }

  release(agentId: string): void {
    this.running--
    this.busyAgents.delete(agentId)
    for (let i = 0; i < this.waiting.length;) {
      const entry = this.waiting[i] as (typeof this.waiting)[number]
      if (!this.canEnter(entry.agentId)) {
        i++
        continue
      }
      this.waiting.splice(i, 1)
      this.enter(entry.agentId)
      entry.turn()
    }
  }

  private canEnter(agentId: string): boolean {
    return this.running < this.limit && !this.busyAgents.has(agentId)
  }

  private enter(agentId: string): void {
    this.running++
    this.busyAgents.add(agentId)
  }
}
