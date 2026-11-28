import { randomBytes, randomUUID } from 'node:crypto'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'

import {
  actionForTool,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
} from '@capricorn/agents'

import type { PendingApprovals } from '../../../application/pending-approvals.js'
import type {
  PermissionServerPort,
  PermissionServerRun,
  PermissionServerSession,
} from '../../../application/ports/outbound/permission-server.port.js'

const SERVER_NAME = 'capricorn_perm'
const TOOL = 'decide'
const HOST = '127.0.0.1'
const MAX_COMMAND = 2000
const MAX_PATH = 1024
const MAX_TOOL_NAME = 64

type Reply =
  | { behavior: 'allow'; updatedInput: Record<string, unknown> }
  | { behavior: 'deny'; message: string }

const DENIED: Reply = { behavior: 'deny', message: PERMISSION_DENIED_MESSAGE }

const stringField = (
  input: Record<string, unknown>,
  field: string,
  max: number,
): string | null => {
  const value = input[field]
  return typeof value === 'string' ? value.slice(0, max) : null
}

const summarize = (req: PermissionRequest): string => {
  if (req.command !== null) return `Rodando ${req.command}`
  if (req.path !== null) {
    return `${req.action === 'READ' ? 'Lendo' : 'Editando'} ${req.path}`
  }
  return req.toolName
}

/**
 * Servidor MCP (Streamable HTTP, sem sessão, resposta por SSE com keepalive) que o
 * `claude -p` consulta pelo `--permission-prompt-tool`. Um servidor HTTP por runner, só em
 * 127.0.0.1 e numa porta livre do SO; cada execução tem um token aleatório no caminho.
 */
export class PermissionMcpServer implements PermissionServerPort {
  private readonly runs = new Map<string, PermissionServerRun>()
  private listening: Promise<{ server: Server; port: number }> | undefined

  constructor(private readonly pending: PendingApprovals) {}

  async open(run: PermissionServerRun): Promise<PermissionServerSession> {
    const { port } = await this.start()
    const token = randomBytes(24).toString('base64url')
    this.runs.set(token, run)
    const url = `http://${HOST}:${port}/mcp/${token}`
    return {
      mcpConfig: JSON.stringify({
        mcpServers: { [SERVER_NAME]: { type: 'http', url } },
      }),
      toolName: `mcp__${SERVER_NAME}__${TOOL}`,
      close: () => {
        this.runs.delete(token)
        this.pending.failRun(run.runId, PERMISSION_DENIED_MESSAGE)
        return Promise.resolve()
      },
    }
  }

  /** Fecha o servidor HTTP (o runner está desligando). */
  async stop(): Promise<void> {
    const listening = this.listening
    this.listening = undefined
    if (listening === undefined) return
    const { server } = await listening
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }

  private start(): Promise<{ server: Server; port: number }> {
    this.listening ??= new Promise((resolve) => {
      const server = createServer((req, res) => void this.handle(req, res))
      server.listen(0, HOST, () => {
        resolve({ server, port: (server.address() as AddressInfo).port })
      })
    })
    return this.listening
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const token = /^\/mcp\/([^/?]+)/.exec(String(req.url))?.[1]
    const run = token === undefined ? undefined : this.runs.get(token)
    if (run === undefined) {
      res.writeHead(404).end()
      return
    }
    const mcp = new McpServer({ name: SERVER_NAME, version: '1.0.0' })
    mcp.registerTool(
      TOOL,
      {
        description: 'Decide se o Claude Code pode usar a ferramenta.',
        inputSchema: {
          tool_name: z.string(),
          input: z.record(z.string(), z.unknown()),
          tool_use_id: z.string().optional(),
        },
      },
      async ({ tool_name, input }, extra) => {
        const reply = await this.decide(run, tool_name, input, extra.signal)
        return { content: [{ type: 'text', text: JSON.stringify(reply) }] }
      },
    )
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    })
    res.on('close', () => void mcp.close())
    await mcp.connect(transport)
    await transport.handleRequest(req, res)
  }

  private async decide(
    run: PermissionServerRun,
    toolName: string,
    input: Record<string, unknown>,
    requestSignal: AbortSignal,
  ): Promise<Reply> {
    const action = actionForTool(toolName, input)
    if (action === null || run.signal.aborted) return DENIED
    const level = run.permissions[action]
    if (level === 'allow') return { behavior: 'allow', updatedInput: input }
    if (level === 'deny') return DENIED
    const req: PermissionRequest = {
      requestKey: randomUUID(),
      action,
      toolName: toolName.slice(0, MAX_TOOL_NAME),
      command:
        toolName === 'Bash' ? stringField(input, 'command', MAX_COMMAND) : null,
      path:
        stringField(input, 'file_path', MAX_PATH) ??
        stringField(input, 'notebook_path', MAX_PATH),
    }
    run.onAsk(req)
    run.onWaiting(`Esperando a Sua vez · ${summarize(req)}`)
    const { decision, message } = await this.pending.wait(
      req.requestKey,
      run.runId,
      AbortSignal.any([run.signal, requestSignal]),
    )
    if (decision === 'allow') return { behavior: 'allow', updatedInput: input }
    return { behavior: 'deny', message: message ?? PERMISSION_DENIED_MESSAGE }
  }
}
