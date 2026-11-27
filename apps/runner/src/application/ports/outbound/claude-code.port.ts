import type { ClaudeEvent } from '@capricorn/agents'

export interface ClaudeRunRequest {
  readonly prompt: string
  readonly cwd: string
  readonly model?: string | undefined
  readonly resumeSessionId?: string | undefined
  readonly allowedTools: readonly string[]
  readonly signal: AbortSignal
}

/** Executa o Claude Code em stream. Aborta pelo `signal`; o iterator termina sem lançar. */
export interface ClaudeCodePort {
  run(req: ClaudeRunRequest): AsyncIterable<ClaudeEvent>
}

export interface ClaudeAuthPort {
  isLoggedIn(): Promise<boolean>
}
