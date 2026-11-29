import { RUNNER_GONE_MESSAGE } from '@capricorn/agents'

import type { CliDeps } from '../adapters/inbound/cli/commands.js'
import { createPrompter } from '../adapters/inbound/cli/prompt.js'
import { consoleLogger, type Logger } from '../adapters/logger.js'
import { ClaudeAuth } from '../adapters/outbound/claude-code/claude-auth.adapter.js'
import { ClaudeCodeStream } from '../adapters/outbound/claude-code/claude-code-stream.adapter.js'
import { ApiSession } from '../adapters/outbound/cloud/api-session.adapter.js'
import { WsCloudLink } from '../adapters/outbound/cloud/ws-cloud-link.adapter.js'
import { JsonConfigStore } from '../adapters/outbound/config/json-config-store.adapter.js'
import { FsFolderInspector } from '../adapters/outbound/folders/fs-folder-inspector.adapter.js'
import { NativeFolderPicker } from '../adapters/outbound/folders/native-folder-picker.adapter.js'
import { nodeExecFile } from '../adapters/outbound/folders/node-exec-file.js'
import { nodeFolderFs } from '../adapters/outbound/folders/node-folder-fs.js'
import { KeyringKeyVault } from '../adapters/outbound/keyring/keyring-key-vault.adapter.js'
import { agentModel } from '../adapters/outbound/mastra/agent-model.js'
import { MastraAgentBrain } from '../adapters/outbound/mastra/mastra-agent-brain.adapter.js'
import { PermissionMcpServer } from '../adapters/outbound/permissions/permission-mcp-server.adapter.js'
import { GitWorkspace } from '../adapters/outbound/workspace/git-workspace.adapter.js'
import { PendingApprovals } from '../application/pending-approvals.js'
import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type { ClaudeAuthPort } from '../application/ports/outbound/claude-code.port.js'
import type { ConfigStorePort } from '../application/ports/outbound/config-store.port.js'
import type { FolderInspectorPort } from '../application/ports/outbound/folder-inspector.port.js'
import type { FolderPickerPort } from '../application/ports/outbound/folder-picker.port.js'
import type { KeyVaultPort } from '../application/ports/outbound/key-vault.port.js'
import type { WorkspacePort } from '../application/ports/outbound/workspace.port.js'
import { RunRegistry } from '../application/run-registry.js'
import { CancelRun } from '../application/use-cases/cancel-run.use-case.js'
import { HandleChatMessage } from '../application/use-cases/handle-chat-message.use-case.js'
import { HandleTaskAssign } from '../application/use-cases/handle-task-assign.use-case.js'
import { InspectFolder } from '../application/use-cases/inspect-folder.use-case.js'
import { LinkProject } from '../application/use-cases/link-project.use-case.js'
import { PickFolder } from '../application/use-cases/pick-folder.use-case.js'
import { ResolveApproval } from '../application/use-cases/resolve-approval.use-case.js'

export interface ContainerOptions {
  /** Sinal que desliga o `start` (o `main` liga ao SIGINT/SIGTERM só quando o runner sobe). */
  readonly stopSignal: () => AbortSignal
  readonly config?: ConfigStorePort
  readonly keys?: KeyVaultPort
  readonly claudeAuth?: ClaudeAuthPort
  readonly brain?: AgentBrainPort
  readonly picker?: FolderPickerPort
  readonly inspector?: FolderInspectorPort
  /** Worktree dos planos (`~/.capricorn/worktrees/<projectId>/<slug>`). */
  readonly workspace?: WorkspacePort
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

/** Limite das chamadas ao `git` ao ler a pasta. O seletor de pastas não tem limite. */
const GIT_TIMEOUT_MS = 10_000
/** Limite de cada `git` da worktree do plano: o checkout de um repositório grande demora. */
const WORKTREE_TIMEOUT_MS = 120_000

const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve()
    else signal.addEventListener('abort', () => resolve(), { once: true })
  })

/**
 * Liga os adapters reais (keychain, `~/.capricorn/runner.json`, `claude`, Mastra, API, MCP local de
 * permissões) aos casos de uso e entrega as dependências da CLI.
 */
export function createContainer(options: ContainerOptions): CliDeps {
  const keys = options.keys ?? new KeyringKeyVault()
  const config = options.config ?? new JsonConfigStore()
  const claudeAuth = options.claudeAuth ?? new ClaudeAuth()
  const brain =
    options.brain ?? new MastraAgentBrain(new ClaudeCodeStream(), agentModel())
  const picker =
    options.picker ?? new NativeFolderPicker(process.platform, nodeExecFile())
  const inspector =
    options.inspector ??
    new FsFolderInspector(
      nodeExecFile({ timeoutMs: GIT_TIMEOUT_MS }),
      nodeFolderFs,
    )
  const workspace =
    options.workspace ??
    new GitWorkspace(nodeExecFile({ timeoutMs: WORKTREE_TIMEOUT_MS }))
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
    const pending = new PendingApprovals()
    const permissionServer = new PermissionMcpServer(pending, logger)
    const runDeps = {
      brain,
      claudeAuth,
      config,
      link,
      runs,
      permissionServer,
    }
    const handle = new HandleChatMessage(runDeps)
    const handleTask = new HandleTaskAssign({
      ...runDeps,
      workspace,
      warn: (message) => logger.warn(message),
    })
    const resolveApproval = new ResolveApproval(pending)
    const cancel = new CancelRun(runs)
    const pick = new PickFolder({ picker, link })
    const inspect = new InspectFolder({ inspector, config, link })
    const linkProject = new LinkProject({ config, link })
    link.onCommand((command) => {
      switch (command.type) {
        case 'chat.message':
          return handle.execute(command)
        case 'run.cancel':
          return cancel.execute(command)
        case 'folder.pick':
          return pick.execute(command)
        case 'folder.inspect':
          return inspect.execute(command)
        case 'project.link':
          return linkProject.execute(command)
        case 'approval.resolved':
          return resolveApproval.execute(command)
        case 'task.assign':
          return handleTask.execute(command)
      }
    })
    try {
      await link.connect()
      logger.info('Runner ligado. Para sair, Ctrl+C.')
      await Promise.race([fatal, aborted(options.stopSignal())])
    } finally {
      // Desligando: as respostas em andamento param (o `claude` e o Mastra recebem o abort),
      // os `run.finished{cancelled}` e os acks dos comandos chegam à nuvem e só então fecha.
      // Sem isso, a nuvem reenviaria o `chat.message` (ou o `task.assign`) e o próximo processo rodaria de novo.
      // Quem esperava a Sua vez termina `failed` (o pedido continua lá, mas a execução não volta).
      for (const runId of pending.waitingRuns()) {
        pending.failRun(runId, RUNNER_GONE_MESSAGE)
        runs.abandon(runId)
      }
      runs.cancelAll()
      await link.drain(options.shutdownTimeoutMs ?? SHUTDOWN_TIMEOUT_MS)
      await link.close()
      await permissionServer.stop()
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
