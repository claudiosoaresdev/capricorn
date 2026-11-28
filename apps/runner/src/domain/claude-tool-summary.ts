import { isAbsolute, relative, resolve, sep } from 'node:path'

const stringField = (input: unknown, field: string): string | undefined => {
  if (typeof input !== 'object' || input === null) return undefined
  const value = (input as Record<string, unknown>)[field]
  return typeof value === 'string' ? value : undefined
}

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
/** Tamanho máximo do comando no resumo do Bash. */
const MAX_COMMAND = 80

/** O arquivo relativo à pasta do projeto quando está dentro dela; fora dela, o caminho absoluto. */
const shownPath = (file: string, cwd: string): string => {
  const absolute = resolve(cwd, file)
  const inside = relative(cwd, absolute)
  const outside =
    inside === '' ||
    inside === '..' ||
    inside.startsWith(`..${sep}`) ||
    isAbsolute(inside)
  return outside ? absolute : inside
}

/** O comando numa linha só, cortado em {@link MAX_COMMAND} caracteres. */
const shownCommand = (command: string): string => {
  const line = command.replace(/\s+/g, ' ').trim()
  return line.length > MAX_COMMAND ? `${line.slice(0, MAX_COMMAND - 1)}…` : line
}

/**
 * Resumo discreto, em pt-BR, de uma ferramenta que o Claude Code usou — o que aparece no chat como
 * "Lendo src/a.ts", "Editando src/a.ts" ou "Rodando npm test". Ferramentas sem resumo próprio (ou com
 * entrada inesperada) mostram só o nome.
 */
export const summarizeClaudeToolUse = (
  name: string,
  input: unknown,
  cwd: string,
): string => {
  if (name === 'Read') {
    const file = stringField(input, 'file_path')
    if (file !== undefined) return `Lendo ${shownPath(file, cwd)}`
  }
  if (EDIT_TOOLS.has(name)) {
    const file =
      stringField(input, 'file_path') ?? stringField(input, 'notebook_path')
    if (file !== undefined) return `Editando ${shownPath(file, cwd)}`
  }
  if (name === 'Bash') {
    const command = stringField(input, 'command')
    if (command !== undefined) return `Rodando ${shownCommand(command)}`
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
