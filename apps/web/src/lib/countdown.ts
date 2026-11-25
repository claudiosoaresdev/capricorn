/** Segundos inteiros até `isoDate` (arredonda para cima; nunca negativo). */
export function secondsUntil(
  isoDate: string,
  now: number = Date.now(),
): number {
  const target = Date.parse(isoDate)
  if (Number.isNaN(target)) return 0
  return Math.max(0, Math.ceil((target - now) / 1000))
}

/** `108` → `"1:48"`. */
export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}
