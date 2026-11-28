import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const LEADING_TILDE = /^~(?=$|[\\/])/

/**
 * A forma canônica de um caminho de pasta: `~` vira a pasta da pessoa, o resto passa por
 * `path.resolve` (absoluto, sem `.`/`..` e sem separador no fim, menos na raiz `/`).
 * Inspeção, ligação e a comparação com projetos já ligados usam todos esta forma.
 */
export function normalizeFolderPath(path: string, home = homedir()): string {
  const expanded = LEADING_TILDE.test(path) ? join(home, path.slice(1)) : path
  return resolve(expanded)
}
