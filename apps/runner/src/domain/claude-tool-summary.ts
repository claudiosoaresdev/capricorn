import { relative, resolve } from 'node:path'

const stringField = (input: unknown, field: string): string | undefined => {
  if (typeof input !== 'object' || input === null) return undefined
  const value = (input as Record<string, unknown>)[field]
  return typeof value === 'string' ? value : undefined
}

/**
 * Resumo discreto, em pt-BR, de uma ferramenta que o Claude Code usou — o que aparece no chat como
 * "Lendo src/a.ts". Ferramentas sem resumo próprio (ou com entrada inesperada) mostram só o nome.
 */
export const summarizeClaudeToolUse = (
  name: string,
  input: unknown,
  cwd: string,
): string => {
  if (name === 'Read') {
    const file = stringField(input, 'file_path')
    if (file !== undefined) return `Lendo ${relative(cwd, resolve(cwd, file))}`
  }
  if (name === 'Grep') {
    const pattern = stringField(input, 'pattern')
    if (pattern !== undefined) return `Buscando "${pattern}"`
  }
  if (name === 'Glob') {
    const pattern = stringField(input, 'pattern')
    if (pattern !== undefined) return `Procurando ${pattern}`
  }
  return name
}
