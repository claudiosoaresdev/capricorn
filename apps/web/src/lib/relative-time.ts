const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS

/**
 * Unidade do "há…" (`useFormatter().relativeTime`): minutos, horas e então
 * dias (Paper: "há 12 dias", "Parado · há 3 dias").
 */
export function relativeUnit(elapsedMs: number): 'minute' | 'hour' | 'day' {
  if (elapsedMs < HOUR_MS) return 'minute'
  if (elapsedMs < DAY_MS) return 'hour'
  return 'day'
}
