import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type AgentPermissions,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
} from '@capricorn/agents'

import { PendingApprovals } from '../../../application/pending-approvals.js'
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
  for (const client of clients.splice(0)) await client.close()
  await server.stop()
})

const setup = async (
  overrides: { permissions?: Partial<AgentPermissions>; runId?: string } = {},
  pending = new PendingApprovals(),
) => {
  server ??= new PermissionMcpServer(pending)
  const asks: PermissionRequest[] = []
  const waiting: string[] = []
  const controller = new AbortController()
  const runId = overrides.runId ?? 'r1'
  const session = await server.open({
    runId,
    agentId: 'a1',
    permissions: { ...PERMISSIONS, ...overrides.permissions },
    onAsk: (req) => asks.push(req),
    onWaiting: (summary) => waiting.push(summary),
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
  return { session, url, decide, asks, waiting, controller, pending, runId }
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
    const { decide, asks, waiting } = await setup({}, pending)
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
    expect(await isSettled(reply)).toBe(false)
    // decisão de outra execução não solta a espera
    expect(pending.resolve(resolved('r2', ask.requestKey, 'allow'))).toBe(false)
    expect(await isSettled(reply)).toBe(false)
    expect(pending.resolve(resolved('r1', ask.requestKey, 'allow'))).toBe(true)
    await expect(reply).resolves.toEqual({
      behavior: 'allow',
      updatedInput: input,
    })
    // segunda decisão: já respondido
    expect(pending.resolve(resolved('r1', ask.requestKey, 'deny'))).toBe(false)
  })

  it('Bash npm test with RUN_COMMAND allow answers allow at once (Review Focus 3)', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { decide, asks } = await setup()
    await expect(decide('Bash', { command: 'npm test' })).resolves.toEqual({
      behavior: 'allow',
      updatedInput: { command: 'npm test' },
    })
    expect(asks).toEqual([])
  })

  it('denies without a request when the level is deny or the tool is unknown', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { decide, asks } = await setup({ permissions: { PUSH: 'deny' } })
    const denied = { behavior: 'deny', message: PERMISSION_DENIED_MESSAGE }
    await expect(decide('Bash', { command: 'git push' })).resolves.toEqual(
      denied,
    )
    await expect(decide('WebFetch', { url: 'https://x' })).resolves.toEqual(
      denied,
    )
    expect(asks).toEqual([])
  })

  it('a deny decision sends its message to the model, or the default one', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks } = await setup({}, pending)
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
    expect(byTool('Esperando a Sua vez · Editando /p/a.ts')).toHaveLength(1)
    expect(byTool('Esperando a Sua vez · Lendo /p/b.ts')).toHaveLength(1)
    expect(waiting).toContain('Esperando a Sua vez · Grep')
    expect(waiting).toContain('Esperando a Sua vez · Bash')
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
    const { decide, asks, controller } = await setup({}, pending)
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
  })

  it('failRun denies the waiting call with the given message', async () => {
    const pending = new PendingApprovals()
    server = new PermissionMcpServer(pending)
    const { decide, asks } = await setup({}, pending)
    const reply = decide('Bash', { command: 'git push' })
    await vi.waitFor(() => expect(asks).toHaveLength(1))
    pending.failRun('r1', 'O pedido expirou.')
    await expect(reply).resolves.toEqual({
      behavior: 'deny',
      message: 'O pedido expirou.',
    })
  })

  it('answers 404 to an unknown token or path, and after close', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    const { url, session, decide, asks } = await setup()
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
  })

  it('stop without a started server does nothing', async () => {
    server = new PermissionMcpServer(new PendingApprovals())
    await expect(server.stop()).resolves.toBeUndefined()
  })
})
