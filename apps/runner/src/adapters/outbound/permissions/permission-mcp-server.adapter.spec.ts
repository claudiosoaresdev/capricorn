import { request as httpRequest } from 'node:http'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type AgentPermissions,
  APPROVAL_EXPIRED_MESSAGE,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
} from '@capricorn/agents'

import { PendingApprovals } from '../../../application/pending-approvals.js'
import type { PermissionToolLine } from '../../../application/ports/outbound/permission-server.port.js'
import { PermissionMcpServer } from './permission-mcp-server.adapter.js'

const PERMISSIONS: AgentPermissions = {
  READ: 'allow',
  EDIT: 'ask',
  RUN_COMMAND: 'allow',
  PUSH: 'ask',
  MERGE: 'deny',
}

let server: PermissionMcpServer
const clients: Client[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  for (const client of clients.splice(0)) await client.close()
  await server.stop()
})

const CWD = '/p'

const setup = async (
  overrides: { permissions?: Partial<AgentPermissions>; runId?: string } = {},
  pending = new PendingApprovals(),
) => {
  server ??= new PermissionMcpServer(pending)
  const asks: PermissionRequest[] = []
  const waiting: string[] = []
  const decided: PermissionToolLine[] = []
  const waitingLines: PermissionToolLine[] = []
  const controller = new AbortController()
  const runId = overrides.runId ?? 'r1'
  const session = await server.open({
    runId,
    agentId: 'a1',
    cwd: CWD,
    permissions: { ...PERMISSIONS, ...overrides.permissions },
    onAsk: (req) => asks.push(req),
    onWaiting: (line) => {
      waitingLines.push(line)
      waiting.push(line.summary)
    },
    onDecided: (line) => decided.push(line),
    signal: controller.signal,
  })
  const config = JSON.parse(session.mcpConfig) as {
    mcpServers: { capricorn_perm: { type: string; url: string } }
  }
  const url = config.mcpServers.capricorn_perm.url
  const client = new Client({ name: 'test', version: '0.0.0' })
  clients.push(client)
  await client.connect(new StreamableHTTPClientTransport(new URL(url)))
  const decide = async (tool_name: string, input: Record<string, unknown>) => {
    const result = await client.callTool({
      name: 'decide',
      arguments: { tool_name, input, tool_use_id: 'toolu_1' },
    })
    const content = result.content as { type: string; text: string }[]
    return JSON.parse(content[0]!.text) as unknown
  }
  return {
    session,
    url,
    decide,
    asks,
    waiting,
    waitingLines,
    decided,
    controller,
    pending,
    runId,
  }
}

const resolved = (
  runId: string,
  requestKey: string,
  decision: 'allow' | 'deny',
  message: string | null = null,
) => ({
  type: 'approval.resolved' as const,
  approvalId: 'ap1',
  runId,
  requestKey,
  decision,
  message,
})

const isSettled = async (promise: Promise<unknown>): Promise<boolean> => {
  let done = false
  void promise.then(() => (done = true))
  await new Promise((r) => setTimeout(r, 50))
  return done
}

describe('PermissionMcpServer', () => {
  it('hands out a local http mcp config with a per-run token, one server per runner', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const first = await setup()
    const second = await setup({ runId: 'r2' })
    expect(first.session.toolName).toBe('mcp__capricorn_perm__decide')
    expect(first.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp\/[\w-]{20,}$/)
    expect(new URL(first.url).port).toBe(new URL(second.url).port)
    expect(first.url).not.toBe(second.url)
    expect(JSON.parse(first.session.mcpConfig)).toEqual({
      mcpServers: { capricorn_perm: { type: 'http', url: first.url } },
    })
  })

  it('Bash git push with PUSH ask opens a request and answers only after the decision', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, waiting, waitingLines, decided } = await setup(
      {},
      pending,
    )
    const input = { command: 'git push origin main', description: 'push' }
    const reply = decide('Bash', input)
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    const ask = asks[0]!
    expect(ask).toEqual({
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      action: 'PUSH',
      toolName: 'Bash',
      command: 'git push origin main',
      path: null,
    })
    expect(waiting).toEqual([
      'Esperando a Sua vez · Rodando git push origin main',
    ])
    expect(waitingLines[0]?.name).toBe('Bash')
    expect(await isSettled(reply)).toBe(false)
    // decisão de outra execução não solta a espera
    expect(pending.resolve(resolved('r2', ask.requestKey, 'allow'))).toBe(false)
    expect(await isSettled(reply)).toBe(false)
    expect(pending.resolve(resolved('r1', ask.requestKey, 'allow'))).toBe(true)
    await expect(reply).resolves.toEqual({
      behavior: 'allow',
      updatedInput: input,
    })
    expect(decided).toEqual([
      { name: 'Bash', summary: 'Liberado · Rodando git push origin main' },
    ])
    // segunda decisão: já respondido
    expect(pending.resolve(resolved('r1', ask.requestKey, 'deny'))).toBe(false)
  })

  it('a decision by policy (no approvalId, stale snapshot) settles the wait and shows the decided line', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, waiting, decided } = await setup({}, pending)
    // depois de um "Sempre para", o mesmo run pergunta de novo: a nuvem responde pela política
    const pushed = decide('Bash', { command: 'git push origin main' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    expect(
      pending.resolve({
        ...resolved('r1', asks[0]!.requestKey, 'allow'),
        approvalId: null,
      }),
    ).toBe(true)
    await expect(pushed).resolves.toEqual({
      behavior: 'allow',
      updatedInput: { command: 'git push origin main' },
    })
    const edited = decide('Edit', { file_path: '/p/a.ts' })
    await vi.waitFor(() => expect(asks).toHaveLength(2))
    pending.resolve({
      ...resolved('r1', asks[1]!.requestKey, 'deny', PERMISSION_DENIED_MESSAGE),
      approvalId: null,
    })
    await expect(edited).resolves.toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    expect(waiting).toHaveLength(2)
    expect(decided).toEqual([
      { name: 'Bash', summary: 'Liberado · Rodando git push origin main' },
      {
        name: 'Edit',
        summary: 'Recusado · Editando a.ts — Sem permissão neste projeto.',
      },
    ])
  })

  it('Bash npm test with RUN_COMMAND allow answers allow at once (Review Focus 3)', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { decide, asks, waiting, decided } = await setup()
    await expect(decide('Bash', { command: 'npm test' })).resolves.toEqual({
      behavior: 'allow',
      updatedInput: { command: 'npm test' },
    })
    expect(asks).toEqual([])
    expect(waiting).toEqual([])
    expect(decided).toEqual([])
  })

  it('denies without a request when the level is deny, unknown or the tool is unknown', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { decide, asks, decided } = await setup({
      permissions: {
        PUSH: 'deny',
        // nível fora do esperado: recusa (só `ask` pergunta e só `allow` libera)
        EDIT: 'Allow' as never,
        RUN_COMMAND: undefined as never,
      },
    })
    const denied = { behavior: 'deny', message: PERMISSION_DENIED_MESSAGE }
    await expect(decide('Bash', { command: 'git push' })).resolves.toEqual(
      denied,
    )
    await expect(decide('WebFetch', { url: 'https://x' })).resolves.toEqual(
      denied,
    )
    await expect(decide('Edit', { file_path: '/p/a.ts' })).resolves.toEqual(
      denied,
    )
    await expect(decide('Bash', { command: 'npm test' })).resolves.toEqual(
      denied,
    )
    expect(asks).toEqual([])
    // cada recusa imediata deixa a linha "Recusado" (a ferramenta do stream já saiu como comum)
    expect(decided.map((line) => line.summary)).toEqual([
      expect.stringMatching(
        /^Recusado · .*git push — Sem permissão neste projeto\.$/,
      ),
      expect.stringMatching(/^Recusado · .* — Sem permissão neste projeto\.$/),
      expect.stringMatching(
        /^Recusado · .*a\.ts — Sem permissão neste projeto\.$/,
      ),
      expect.stringMatching(
        /^Recusado · .*npm test — Sem permissão neste projeto\.$/,
      ),
    ])
  })

  it('a deny decision sends its message to the model, or the default one', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, decided } = await setup({}, pending)
    const first = decide('Write', { file_path: '/p/a.ts', content: 'x' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    expect(asks[0]).toMatchObject({
      action: 'EDIT',
      toolName: 'Write',
      command: null,
      path: '/p/a.ts',
    })
    pending.resolve(resolved('r1', asks[0]!.requestKey, 'deny', 'Agora não.'))
    await expect(first).resolves.toEqual({
      behavior: 'deny',
      message: 'Agora não.',
    })
    const second = decide('NotebookEdit', { notebook_path: '/p/n.ipynb' })
    await vi.waitFor(() => expect(asks).toHaveLength(2))
    expect(asks[1]!.path).toBe('/p/n.ipynb')
    pending.resolve(resolved('r1', asks[1]!.requestKey, 'deny'))
    await expect(second).resolves.toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    const third = decide('Edit', { file_path: '/fora/c.ts' })
    await vi.waitFor(() => expect(asks).toHaveLength(3))
    pending.resolve(
      resolved('r1', asks[2]!.requestKey, 'deny', APPROVAL_EXPIRED_MESSAGE),
    )
    await third
    expect(decided).toEqual([
      { name: 'Write', summary: 'Recusado · Editando a.ts — Agora não.' },
      { name: 'NotebookEdit', summary: 'Recusado · Editando n.ipynb' },
      {
        name: 'Edit',
        summary: 'Recusado · Editando /fora/c.ts — O pedido expirou.',
      },
    ])
  })

  it('summarizes edits, reads and bare tools, and truncates command and path', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, waiting } = await setup(
      { permissions: { READ: 'ask', RUN_COMMAND: 'ask' } },
      pending,
    )
    const replies = [
      decide('Edit', { file_path: '/p/a.ts' }),
      decide('Read', { file_path: '/p/b.ts' }),
      decide('Grep', { pattern: 'x' }),
      decide('Bash', { command: 'x'.repeat(2500) }),
      decide('Bash', { command: 1 }),
      decide('Write', { file_path: 'y'.repeat(1500) }),
    ]
    await vi.waitFor(() => expect(asks).toHaveLength(6))
    const byTool = (summaryStart: string) =>
      waiting.filter((w) => w.startsWith(summaryStart))
    expect(byTool('Esperando a Sua vez · Editando a.ts')).toHaveLength(1)
    expect(byTool('Esperando a Sua vez · Lendo b.ts')).toHaveLength(1)
    expect(waiting).toContain('Esperando a Sua vez · Buscando "x"')
    expect(waiting).toContain('Esperando a Sua vez · Bash')
    expect(waiting).toContain(
      `Esperando a Sua vez · Rodando ${'x'.repeat(79)}…`,
    )
    const long = asks.find((a) => a.command !== null && a.command.length > 100)
    expect(long?.command).toHaveLength(2000)
    const longPath = asks.find((a) => a.path !== null && a.path.length > 100)
    expect(longPath?.path).toHaveLength(1024)
    for (const ask of asks)
      pending.resolve(resolved('r1', ask.requestKey, 'allow'))
    await Promise.all(replies)
  })

  it('denies and ends the wait when the run is cancelled', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, controller, decided } = await setup({}, pending)
    const reply = decide('Bash', { command: 'git push' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    controller.abort()
    await expect(reply).resolves.toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    // já cancelada: recusa sem abrir pedido
    await expect(decide('Bash', { command: 'git push' })).resolves.toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    expect(asks).toHaveLength(1)
    expect(decided).toEqual([])
  })

  it('failRun denies the waiting call with the given message', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks, decided } = await setup({}, pending)
    const reply = decide('Bash', { command: 'git push' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    pending.failRun('r1', 'O computador desligou.')
    await expect(reply).resolves.toEqual({
      behavior: 'deny',
      message: 'O computador desligou.',
    })
    expect(decided).toEqual([])
  })

  it('answers 404 to an unknown token or path, and after close', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { url, session, decide, asks, decided } = await setup()
    const origin = new URL(url).origin
    const post = (to: string) =>
      fetch(to, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
    expect((await post(`${origin}/mcp/wrong-token`)).status).toBe(404)
    expect((await post(`${origin}/other`)).status).toBe(404)
    const reply = decide('Bash', { command: 'git push' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    await session.close()
    await expect(reply).resolves.toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    expect((await post(url)).status).toBe(404)
    expect(decided).toEqual([])
  })

  /** POST cru, para mandar o corpo em duas partes ou com outro `Host`. */
  const rawCall = (
    url: string,
    options: { host?: string; beforeEnd?: () => Promise<void> } = {},
  ) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'decide',
          arguments: { tool_name: 'Bash', input: { command: 'git push' } },
        },
      })
      const target = new URL(url)
      const req = httpRequest(
        {
          host: target.hostname,
          port: target.port,
          path: target.pathname,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'content-length': Buffer.byteLength(body),
            ...(options.host === undefined ? {} : { host: options.host }),
          },
        },
        (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (chunk: string) => (text += chunk))
          res.on('end', () => resolve({ status: res.statusCode!, body: text }))
        },
      )
      req.on('error', reject)
      const half = Math.floor(body.length / 2)
      req.write(body.slice(0, half))
      void (options.beforeEnd ?? (() => Promise.resolve()))().then(() =>
        req.end(body.slice(half)),
      )
    })

  it('asks nothing for a request that was already coming in when the run closed', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { url, session, asks, waiting } = await setup()
    const reply = await rawCall(url, {
      beforeEnd: async () => {
        await new Promise((r) => setTimeout(r, 30))
        await session.close()
      },
    })
    expect(reply.status).toBe(200)
    // resposta por SSE: a linha `data:` traz a resposta JSON-RPC da tool
    const data = reply.body
      .split('\n')
      .find((line) => line.startsWith('data: '))!
      .slice('data: '.length)
    const rpc = JSON.parse(data) as {
      result: { content: { type: string; text: string }[] }
    }
    expect(JSON.parse(rpc.result.content[0]!.text)).toEqual({
      behavior: 'deny',
      message: PERMISSION_DENIED_MESSAGE,
    })
    expect(asks).toEqual([])
    expect(waiting).toEqual([])
  })

  it('refuses another Host header (DNS rebinding)', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { url, asks } = await setup()
    const reply = await rawCall(url, { host: 'evil.test' })
    expect(reply.status).toBe(403)
    expect(asks).toEqual([])
  })

  it('answers 500 when handling the request fails, ends a started response, and logs the error', async () => {
    const errors: string[] = []
    server = new PermissionMcpServer(new PendingApprovals(), {
      info: () => {},
      warn: () => {},
      error: (m) => errors.push(m),
    })
    // sem cliente MCP conectado: só os pedidos deste teste passam pelo transporte
    const session = await server.open({
      runId: 'r1',
      agentId: 'a1',
      cwd: CWD,
      permissions: PERMISSIONS,
      onAsk: () => {},
      onWaiting: () => {},
      onDecided: () => {},
      signal: new AbortController().signal,
    })
    const config = JSON.parse(session.mcpConfig) as {
      mcpServers: { capricorn_perm: { url: string } }
    }
    const url = config.mcpServers.capricorn_perm.url
    vi.spyOn(
      StreamableHTTPServerTransport.prototype,
      'handleRequest',
    ).mockRejectedValueOnce(new Error('quebrou'))
    expect((await rawCall(url)).status).toBe(500)
    vi.spyOn(
      StreamableHTTPServerTransport.prototype,
      'handleRequest',
    ).mockImplementationOnce((_req, res) => {
      res.writeHead(200).write('parcial')
      return Promise.reject(new Error('quebrou depois'))
    })
    await expect(rawCall(url)).resolves.toEqual({
      status: 200,
      body: 'parcial',
    })
    expect(errors).toEqual([
      'Falha no MCP de permissões: quebrou',
      'Falha no MCP de permissões: quebrou depois',
    ])
  })

  it('logs to the console by default and stringifies non-Error failures', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    server = new PermissionMcpServer(new PendingApprovals())
    const session = await server.open({
      runId: 'r1',
      agentId: 'a1',
      cwd: CWD,
      permissions: PERMISSIONS,
      onAsk: () => {},
      onWaiting: () => {},
      onDecided: () => {},
      signal: new AbortController().signal,
    })
    const config = JSON.parse(session.mcpConfig) as {
      mcpServers: { capricorn_perm: { url: string } }
    }
    vi.spyOn(
      StreamableHTTPServerTransport.prototype,
      'handleRequest',
    ).mockRejectedValueOnce('texto')
    expect((await rawCall(config.mcpServers.capricorn_perm.url)).status).toBe(
      500,
    )
    expect(error).toHaveBeenCalledWith('Falha no MCP de permissões: texto')
  })

  it('stop without a started server does nothing', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    await expect(server.stop()).resolves.toBeUndefined()
  })
})
