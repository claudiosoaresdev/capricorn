/** Execuções ao mesmo tempo no runner inteiro (neste marco não há limite por agente). */
export const MAX_CONCURRENT_RUNS = 3

/** Motivo do abort quando o runner desliga com a execução esperando a Sua vez (ela termina `failed`). */
export class RunnerGone extends Error {}

/**
 * Estado compartilhado entre `HandleChatMessage` e `CancelRun`: o `AbortController` de cada
 * execução (pelo `runId`) e as vagas, com fila FIFO para quem passa do limite.
 */
export class RunRegistry {
  private readonly controllers = new Map<string, AbortController>()
  private readonly waiting: (() => void)[] = []
  private running = 0

  constructor(private readonly limit: number = MAX_CONCURRENT_RUNS) {}

  /** Registra a execução e devolve o controller dela. */
  register(runId: string): AbortController {
    const controller = new AbortController()
    this.controllers.set(runId, controller)
    return controller
  }

  unregister(runId: string): void {
    this.controllers.delete(runId)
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
   * Espera uma vaga. Resolve `true` com a vaga ocupada (chamar `release` depois) ou `false`
   * se o `signal` abortou antes (sai da fila sem ocupar vaga).
   */
  acquire(signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false)
    if (this.running < this.limit) {
      this.running++
      return Promise.resolve(true)
    }
    return new Promise((resolve) => {
      const turn = () => {
        signal.removeEventListener('abort', leave)
        this.running++
        resolve(true)
      }
      const leave = () => {
        this.waiting.splice(this.waiting.indexOf(turn), 1)
        resolve(false)
      }
      this.waiting.push(turn)
      signal.addEventListener('abort', leave, { once: true })
    })
  }

  release(): void {
    this.running--
    this.waiting.shift()?.()
  }
}
