import type { CliDeps } from '../adapters/inbound/cli/commands.js'
import { createPrompter } from '../adapters/inbound/cli/prompt.js'
import { consoleLogger, type Logger } from '../adapters/logger.js'
import { ClaudeAuth } from '../adapters/outbound/claude-code/claude-auth.adapter.js'
import { ClaudeCodeStream } from '../adapters/outbound/claude-code/claude-code-stream.adapter.js'
import { ApiSession } from '../adapters/outbound/cloud/api-session.adapter.js'
import { WsCloudLink } from '../adapters/outbound/cloud/ws-cloud-link.adapter.js'
import { JsonConfigStore } from '../adapters/outbound/config/json-config-store.adapter.js'
import { KeyringKeyVault } from '../adapters/outbound/keyring/keyring-key-vault.adapter.js'
import { anthropicModel } from '../adapters/outbound/mastra/capri-agent.js'
import { MastraAgentBrain } from '../adapters/outbound/mastra/mastra-agent-brain.adapter.js'
import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type { ClaudeAuthPort } from '../application/ports/outbound/claude-code.port.js'
import type { ConfigStorePort } from '../application/ports/outbound/config-store.port.js'
import type { KeyVaultPort } from '../application/ports/outbound/key-vault.port.js'
import { RunRegistry } from '../application/run-registry.js'
import { CancelRun } from '../application/use-cases/cancel-run.use-case.js'
import { HandleChatMessage } from '../application/use-cases/handle-chat-message.use-case.js'

export interface ContainerOptions {
  /** Sinal que desliga o `start` (o `main` liga ao SIGINT/SIGTERM só quando o runner sobe). */
  readonly stopSignal: () => AbortSignal
  readonly config?: ConfigStorePort
  readonly keys?: KeyVaultPort
  readonly claudeAuth?: ClaudeAuthPort
  readonly brain?: AgentBrainPort
  readonly fetch?: typeof fetch
  readonly logger?: Logger
  readonly stdin?: NodeJS.ReadableStream & { isTTY?: boolean }
  readonly stdout?: NodeJS.WritableStream
  readonly stderr?: NodeJS.WritableStream
  readonly cwd?: () => string
  /** Quanto o `start` espera, ao desligar, pelos `run.finished` e acks. Padrão: 5 s. */
  readonly shutdownTimeoutMs?: number
}

const SHUTDOWN_TIMEOUT_MS = 5000

const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve()
    else signal.addEventListener('abort', () => resolve(), { once: true })
  })

/**
 * Liga os adapters reais (keychain, `~/.capricorn/runner.json`, `claude`, Mastra, API) aos
 * casos de uso e entrega as dependências da CLI.
 */
export function createContainer(options: ContainerOptions): CliDeps {
  const keys = options.keys ?? new KeyringKeyVault()
  const config = options.config ?? new JsonConfigStore()
  const claudeAuth = options.claudeAuth ?? new ClaudeAuth()
  const brain =
    options.brain ??
    new MastraAgentBrain(new ClaudeCodeStream(), keys, anthropicModel)
  const logger = options.logger ?? consoleLogger
  const stdin = options.stdin ?? process.stdin
  const stdout = options.stdout ?? process.stdout
  const stderr = options.stderr ?? process.stderr
  const session = (apiUrl: string) =>
    new ApiSession({
      apiUrl,
      keys,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    })

  const startRunner = async () => {
    const { apiUrl } = await config.load()
    let fail!: (error: Error) => void
    const fatal = new Promise<never>((_, reject) => (fail = reject))
    const link = new WsCloudLink({
      apiUrl,
      session: session(apiUrl),
      logger,
      onFatal: (error) => fail(error),
      hello: async () => {
        const current = await config.load()
        return {
          runnerId: current.runnerId,
          projects: current.projects.map(({ projectId, path }) => ({
            projectId,
            path,
          })),
          claudeLoggedIn: await claudeAuth.isLoggedIn(),
        }
      },
    })
    const runs = new RunRegistry()
    const handle = new HandleChatMessage({
      brain,
      claudeAuth,
      config,
      link,
      runs,
    })
    const cancel = new CancelRun(runs)
    link.onCommand((command) =>
      command.type === 'chat.message'
        ? handle.execute(command)
        : cancel.execute(command),
    )
    try {
      await link.connect()
      logger.info('Runner ligado. Para sair, Ctrl+C.')
      await Promise.race([fatal, aborted(options.stopSignal())])
    } finally {
      // Desligando: as respostas em andamento param (o `claude` e o Mastra recebem o abort),
      // os `run.finished{cancelled}` e os acks dos comandos chegam à nuvem e só então fecha.
      // Sem isso, a nuvem reenviaria o `chat.message` e o próximo processo rodaria de novo.
      runs.cancelAll()
      await link.drain(options.shutdownTimeoutMs ?? SHUTDOWN_TIMEOUT_MS)
      await link.close()
    }
  }

  return {
    config,
    keys,
    session,
    prompter: () => createPrompter(stdin, stdout),
    out: (line) => stdout.write(`${line}\n`),
    err: (line) => stderr.write(`${line}\n`),
    startRunner,
    cwd: options.cwd ?? (() => process.cwd()),
  }
}
