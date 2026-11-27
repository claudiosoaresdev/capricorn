import { spawn } from 'node:child_process'

import { type ClaudeEvent, createClaudeStreamParser } from '@capricorn/agents'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import type {
  ClaudeCodePort,
  ClaudeRunRequest,
} from '../../../application/ports/outbound/claude-code.port.js'
import { claudeEnv } from './claude-env.js'

export interface ClaudeCodeStreamOptions {
  /** Binário do Claude Code. Padrão: `claude`. */
  readonly binary?: string
  /** Argumentos antes dos do `claude` (para rodar o binário via interpretador nos testes). */
  readonly prefixArgs?: readonly string[]
  /** Espera entre SIGTERM e SIGKILL ao abortar. Padrão: 5 s. */
  readonly killTimeoutMs?: number
}

/** Quanto do stderr do `claude` guardamos para a mensagem de erro (o fim). */
const STDERR_LIMIT = 64 * 1024

interface Exit {
  readonly code: number | null
  readonly error?: Error
}

/** Roda `claude -p` em stream-json, somente leitura, e emite os eventos já parseados. */
export class ClaudeCodeStream implements ClaudeCodePort {
  private readonly binary: string
  private readonly prefixArgs: readonly string[]
  private readonly killTimeoutMs: number

  constructor(options: ClaudeCodeStreamOptions = {}) {
    this.binary = options.binary ?? 'claude'
    this.prefixArgs = options.prefixArgs ?? []
    this.killTimeoutMs = options.killTimeoutMs ?? 5000
  }

  async *run(req: ClaudeRunRequest): AsyncGenerator<ClaudeEvent, void> {
    if (req.signal.aborted) return

    const child = spawn(
      this.binary,
      [
        ...this.prefixArgs,
        '-p',
        req.prompt,
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-partial-messages',
        '--permission-mode',
        'dontAsk',
        '--allowedTools',
        req.allowedTools.join(','),
        // nega a leitura do `.env` na raiz e em qualquer subpasta (best effort do Claude Code nas
        // ferramentas de leitura); é variádica, por isso vem antes de outra flag e nunca por último
        // (não pode engolir o resto)
        '--disallowedTools',
        'Read(./.env)',
        'Read(./.env.*)',
        'Read(**/.env)',
        'Read(**/.env.*)',
        // só oferece ao modelo as ferramentas liberadas (sem isso o Bash aparece e é negado)
        '--tools',
        req.allowedTools.join(','),
        // nenhuma configuração do disco (hooks, env, permissões do projeto ou do usuário); o login continua
        '--setting-sources',
        '',
        ...(req.model ? ['--model', req.model] : []),
        ...(req.resumeSessionId ? ['--resume', req.resumeSessionId] : []),
      ],
      { cwd: req.cwd, env: claudeEnv(), stdio: ['ignore', 'pipe', 'pipe'] },
    )
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    let stderr = ''
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk
      if (stderr.length > STDERR_LIMIT) stderr = stderr.slice(-STDERR_LIMIT)
    })
    const exited = new Promise<Exit>((resolve) => {
      child.once('error', (error) => resolve({ code: null, error }))
      child.once('close', (code) => resolve({ code }))
    })

    let killTimer: NodeJS.Timeout | undefined
    let finished = false
    // SIGTERM e, se o processo ignorar, SIGKILL depois de `killTimeoutMs`
    const terminate = () => {
      if (finished) return
      child.kill('SIGTERM')
      killTimer ??= setTimeout(() => child.kill('SIGKILL'), this.killTimeoutMs)
      killTimer.unref()
    }
    req.signal.addEventListener('abort', terminate, { once: true })
    void exited.then(() => {
      finished = true
      clearTimeout(killTimer)
    })

    try {
      const parser = createClaudeStreamParser()
      let gotResult = false
      const emit = function* (events: ClaudeEvent[]) {
        for (const event of events) {
          if (event.kind === 'result') gotResult = true
          yield event
        }
      }

      for await (const chunk of child.stdout as AsyncIterable<string>) {
        yield* emit(parser.push(chunk))
      }
      yield* emit(parser.end())

      const { code, error } = await exited
      if (req.signal.aborted) return
      if (error) {
        throw new ClaudeRunError(
          `Não foi possível iniciar o ${this.binary}: ${error.message}`,
        )
      }
      if (code !== 0 && !gotResult) {
        throw new ClaudeRunError(
          stderr.trim() || `claude saiu com código ${code}`,
        )
      }
    } finally {
      req.signal.removeEventListener('abort', terminate)
      terminate()
    }
  }
}
