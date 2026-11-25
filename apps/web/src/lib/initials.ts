/** Iniciais do avatar: primeira e última palavra ("Ana Lima" → "AL"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : parts
  return letters.map((part) => part?.charAt(0).toUpperCase() ?? '').join('')
}
