/** Primeiro valor de um parâmetro de `searchParams` (Next) ou `null`. */
export function firstParam(
  value: string | string[] | undefined,
): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}
