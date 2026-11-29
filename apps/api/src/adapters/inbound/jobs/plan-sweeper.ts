import type { SweeperLog } from './approval-sweeper.js'

/** Intervalo do varredor dos planos (marco 5: decisão 1a). */
export const PLAN_SWEEP_INTERVAL_MS = 5_000

/**
 * Varredor dos planos: a cada `intervalMs` roda `work` (avançar os planos e, depois, despachar as
 * menções). Mesmo contrato do varredor do Sua vez: uma rodada por vez (a seguinte espera a
 * anterior), erro vai para o log sem derrubar a API, o timer não segura o processo e o `stop`
 * espera a rodada em andamento (senão um despacho ficava pela metade ao desligar).
 */
export function startPlanSweeper(
  work: { execute(): Promise<void> },
  intervalMs = PLAN_SWEEP_INTERVAL_MS,
  log: SweeperLog,
): { stop(): Promise<void> } {
  let round: Promise<void> | null = null
  const timer = setInterval(() => {
    if (round) return
    round = work
      .execute()
      .catch((error: unknown) => {
        log.error({ err: error }, 'falha ao avançar os planos')
      })
      .finally(() => {
        round = null
      })
  }, intervalMs)
  timer.unref()
  return {
    stop: async () => {
      clearInterval(timer)
      await round
    },
  }
}

/**
 * A rodada do varredor: avança os planos e depois responde as menções do feed. A falha dos planos
 * não pula as menções; o que falhou é relançado no fim (as duas falhas juntas).
 */
export function planRound(
  advancePlans: { execute(): Promise<void> },
  dispatchMentions: { execute(): Promise<void> },
): { execute(): Promise<void> } {
  return {
    async execute() {
      const errors: unknown[] = []
      for (const work of [advancePlans, dispatchMentions]) {
        try {
          await work.execute()
        } catch (error) {
          errors.push(error)
        }
      }
      if (errors.length === 1) throw errors[0]
      if (errors.length > 1) {
        throw new AggregateError(errors, 'falhas na rodada dos planos')
      }
    },
  }
}
