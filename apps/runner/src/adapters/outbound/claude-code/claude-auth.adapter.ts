import { execFile } from 'node:child_process'

import type { ClaudeAuthPort } from '../../../application/ports/outbound/claude-code.port.js'
import { claudeEnv } from './claude-env.js'

export interface ClaudeAuthOptions {
  /** Binário do Claude Code. Padrão: `claude`. */
  readonly binary?: string
  /** Argumentos antes dos do `claude` (para rodar o binário via interpretador nos testes). */
  readonly prefixArgs?: readonly string[]
}

/** Confere o login do Claude Code (feito só pelo terminal) via `claude auth status --json`. */
export class ClaudeAuth implements ClaudeAuthPort {
  private readonly binary: string
  private readonly prefixArgs: readonly string[]

  constructor(options: ClaudeAuthOptions = {}) {
    this.binary = options.binary ?? 'claude'
    this.prefixArgs = options.prefixArgs ?? []
  }

  isLoggedIn(): Promise<boolean> {
    return new Promise((resolve) => {
      execFile(
        this.binary,
        [...this.prefixArgs, 'auth', 'status', '--json'],
        { timeout: 15_000, env: claudeEnv() },
        // sem login o claude pode sair com código ≠ 0 e ainda assim imprimir o JSON
        (_error, stdout) => resolve(parseLoggedIn(stdout)),
      )
    })
  }
}

function parseLoggedIn(stdout: string): boolean {
  try {
    const json: unknown = JSON.parse(stdout)
    return (
      typeof json === 'object' &&
      json !== null &&
      (json as { loggedIn?: unknown }).loggedIn === true
    )
  } catch {
    return false
  }
}
