/** A partir de 80% do limite mensal o gasto entra em alerta. */
export const SPENDING_WARN_RATIO = 0.8

export type SpendingState = 'unlimited' | 'ok' | 'warning' | 'exhausted'

export function spendingState(
  spentUsd: number,
  limitUsd: number | null,
): SpendingState {
  if (limitUsd === null) return 'unlimited'
  if (spentUsd >= limitUsd) return 'exhausted'
  if (spentUsd >= SPENDING_WARN_RATIO * limitUsd) return 'warning'
  return 'ok'
}
