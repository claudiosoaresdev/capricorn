import { spawn } from 'node:child_process'

import { z } from 'zod'

import type {
  CodeExecutorPort,
  CodeTaskRequest,
  CodeTaskResult,
} from '../../../application/ports/outbound/code-executor.port.js'

export interface ClaudeCodeExecutorOptions {
  /** Binário do Claude Code. Padrão: `claude`. */
  readonly binary?: string
  /** Diretório de trabalho (o sandbox onde o agente pode mexer). */
  readonly cwd?: string | undefined
}

const outputSchema = z.object({
  result: z.string(),
  session_id: z.string().optional(),
})

/** Executa tarefas via `claude -p` (modo não interativo, saída JSON). */
export class ClaudeCodeExecutor implements CodeExecutorPort {
  private readonly binary: string
  private readonly cwd: string | undefined

  constructor(options: ClaudeCodeExecutorOptions = {}) {
    this.binary = options.binary ?? 'claude'
    this.cwd = options.cwd
  }

  execute(request: CodeTaskRequest): Promise<CodeTaskResult> {
    const args = [
      '-p',
      request.prompt,
      '--output-format',
      'json',
      ...(request.allowedTools.length > 0
        ? ['--allowedTools', request.allowedTools.join(',')]
        : []),
    ]

    return new Promise((resolve, reject) => {
      const child = spawn(this.binary, args, {
        cwd: this.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString()
      })
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString()
      })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`claude saiu com código ${code}: ${stderr.trim()}`))
          return
        }
        try {
          const parsed = outputSchema.parse(JSON.parse(stdout))
          resolve({ output: parsed.result, sessionId: parsed.session_id })
        } catch (error) {
          reject(error)
        }
      })
    })
  }
}
