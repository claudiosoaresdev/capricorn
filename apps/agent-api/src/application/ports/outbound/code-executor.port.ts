export interface CodeTaskRequest {
  readonly prompt: string
  readonly allowedTools: readonly string[]
}

export interface CodeTaskResult {
  readonly output: string
  readonly sessionId?: string | undefined
}

/** Braço executor de código (Claude Code em modo não interativo). */
export interface CodeExecutorPort {
  execute(request: CodeTaskRequest): Promise<CodeTaskResult>
}
