import type { ApprovalResolvedCommand } from '@capricorn/agents'

export interface ApprovalDecision {
  readonly decision: 'allow' | 'deny'
  readonly message: string | null
  /**
   * `true` quando a decisão veio da nuvem (a Sua vez, ou a política de agora quando o
   * `approvalId` é nulo); `false` quando a espera acabou por cancelar ou desligar.
   */
  readonly byPerson: boolean
}

interface Waiting {
  readonly runId: string
  readonly settle: (decision: ApprovalDecision) => void
}

const CANCELLED: ApprovalDecision = {
  decision: 'deny',
  message: null,
  byPerson: false,
}

/**
 * Pedidos de permissão esperando a Sua vez, pelo `requestKey`. Só a decisão com o mesmo
 * `requestKey` **e** `runId` solta a espera, e só uma vez. Execução cancelada → `deny`.
 */
export class PendingApprovals {
  private readonly waits = new Map<string, Waiting>()

  wait(
    requestKey: string,
    runId: string,
    signal: AbortSignal,
  ): Promise<ApprovalDecision> {
    if (signal.aborted) return Promise.resolve(CANCELLED)
    return new Promise((resolve) => {
      const onAbort = () => settle(CANCELLED)
      const settle = (decision: ApprovalDecision) => {
        signal.removeEventListener('abort', onAbort)
        this.waits.delete(requestKey)
        resolve(decision)
      }
      this.waits.set(requestKey, { runId, settle })
      signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  /** Entrega a decisão. `false` se não há espera com esse `requestKey` e esse `runId`. */
  resolve(cmd: ApprovalResolvedCommand['payload']): boolean {
    const waiting = this.waits.get(cmd.requestKey)
    if (waiting?.runId !== cmd.runId) return false
    waiting.settle({
      decision: cmd.decision,
      message: cmd.message,
      byPerson: true,
    })
    return true
  }

  /** Recusa todas as esperas da execução com a mensagem dada (vai ao modelo). */
  failRun(runId: string, message: string): void {
    for (const waiting of [...this.waits.values()]) {
      if (waiting.runId === runId) {
        waiting.settle({ decision: 'deny', message, byPerson: false })
      }
    }
  }

  /** As execuções com algum pedido esperando a Sua vez (cada uma uma vez). */
  waitingRuns(): string[] {
    return [...new Set([...this.waits.values()].map((w) => w.runId))]
  }
}
