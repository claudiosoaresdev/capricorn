/** `execFile` promisificado, mínimo e injetável (falso nos testes). */
export type ExecFile = (
  file: string,
  args: readonly string[],
) => Promise<{ stdout: string }>
