import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

import {
  CLAUDE_MCP_TOOL_TIMEOUT_MS,
  type ClaudeEvent,
  createClaudeStreamParser,
} from '@capricorn/agents'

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

/** Leitura do `.env` negada sem perguntar, na raiz e em qualquer subpasta. */
const ENV_FILE_RULES = [
  'Read(./.env)',
  'Read(./.env.*)',
  'Read(**/.env)',
  'Read(**/.env.*)',
]
/**
 * As mesmas regras do `.env` pelo caminho absoluto da pasta do projeto, para a execução que roda em
 * outra pasta (a worktree do plano): `//<caminho>` é o caminho a partir da raiz do disco na sintaxe
 * de regras do Claude Code (`/<caminho>` seria relativo ao arquivo de configuração).
 */
const projectEnvRules = ({ cwd, projectPath }: ClaudeRunRequest): string[] => {
  if (projectPath === undefined || resolve(projectPath) === resolve(cwd)) {
    return []
  }
  const root = `/${resolve(projectPath)}`
  return [
    `Read(${root}/.env)`,
    `Read(${root}/.env.*)`,
    `Read(${root}/**/.env)`,
    `Read(${root}/**/.env.*)`,
  ]
}
/** `READ` em `deny`: nega toda leitura de arquivo, inclusive a do Bash (`cat`, `grep`…). */
const ALL_READS_RULE = 'Read(**)'
// nega todo Bash (o CLI libera sozinho o Bash só-leitura sem consultar a tool de permissão)
const ALL_BASH_RULE = 'Bash'
/** Ferramentas que o Claude Code vê quando pode perguntar permissão. */
const PERMISSION_TOOLS = 'Read,Grep,Glob,Edit,Write,Bash'
const MCP_TOOL_TIMEOUT_VALUE = String(CLAUDE_MCP_TOOL_TIMEOUT_MS)

/**
 * Modo de permissão. Sem `permission`: `dontAsk` (o que não está em `allowedTools` é negado sem
 * perguntar). Com `permission`: `manual`, que consulta a tool do MCP local de cada execução (só esse
 * MCP: `--strict-mcp-config`). Nunca `--dangerously-skip-permissions` nem `bypassPermissions`.
 */
const permissionArgs = ({ permission, allowedTools }: ClaudeRunRequest) => {
  const allowed =
    allowedTools.length === 0 ? [] : ['--allowedTools', allowedTools.join(',')]
  if (permission === null) {
    return ['--permission-mode', 'dontAsk', ...allowed]
  }
  return [
    '--permission-mode',
    'manual',
    '--permission-prompt-tool',
    permission.toolName,
    '--mcp-config',
    permission.mcpConfig,
    '--strict-mcp-config',
    '--tools',
    PERMISSION_TOOLS,
    ...allowed,
  ]
}

/** Quanto do stderr do `claude` guardamos para a mensagem de erro (o fim). */
const STDERR_LIMIT = 64 * 1024

interface Exit {
  readonly code: number | null
  readonly error?: Error
}

/** Roda `claude -p` em stream-json e emite os eventos já parseados. */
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
        ...permissionArgs(req),
        // nega a leitura do `.env` na raiz e em qualquer subpasta (best effort do Claude Code nas
        // ferramentas de leitura); é variádica, por isso vem antes de outra flag e nunca por último
        // (não pode engolir o resto)
        '--disallowedTools',
        ...ENV_FILE_RULES,
        ...projectEnvRules(req),
        ...(req.permission?.denyReads === true ? [ALL_READS_RULE] : []),
        ...(req.permission?.denyCommands === true ? [ALL_BASH_RULE] : []),
        ...(req.permission === null
          ? // só oferece ao modelo as ferramentas liberadas (sem isso o Bash aparece e é negado)
            ['--tools', req.allowedTools.join(',')]
          : []),
        // nenhuma configuração do disco (hooks, env, permissões do projeto ou do usuário); o login continua
        '--setting-sources',
        '',
        ...(req.model ? ['--model', req.model] : []),
        ...(req.resumeSessionId ? ['--resume', req.resumeSessionId] : []),
      ],
      {
        cwd: req.cwd,
        env:
          req.permission === null
            ? claudeEnv()
            : // a tool de permissão espera a Sua vez: sem isto o CLI corta a chamada em 60 s
              { ...claudeEnv(), MCP_TOOL_TIMEOUT: MCP_TOOL_TIMEOUT_VALUE },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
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
