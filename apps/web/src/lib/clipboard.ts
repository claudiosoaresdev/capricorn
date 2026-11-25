/**
 * Copia texto para a área de transferência. `false` quando não dá: contexto
 * inseguro (http fora do localhost, sem `navigator.clipboard`) ou permissão
 * negada.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
