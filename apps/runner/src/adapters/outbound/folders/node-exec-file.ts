import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import type { ExecFile } from './exec-file.js'

const execFileAsync = promisify(execFile)

const MAX_BUFFER = 10 * 1024 * 1024

/**
 * `ExecFile` de verdade, sobre o `node:child_process` (sem shell). Falha com o erro do Node,
 * que carrega `code` (código de saída ou `'ENOENT'`). Sem `timeoutMs` espera sem limite
 * (o seletor de pastas pode ficar aberto por minutos).
 */
export const nodeExecFile =
  (options: { timeoutMs?: number } = {}): ExecFile =>
  (file, args) =>
    execFileAsync(file, [...args], {
      maxBuffer: MAX_BUFFER,
      ...(options.timeoutMs === undefined
        ? {}
        : { timeout: options.timeoutMs }),
    })
