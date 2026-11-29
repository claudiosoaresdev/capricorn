import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ClaudeEvent } from '@capricorn/agents'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import type { ClaudeRunRequest } from '../../../application/ports/outbound/claude-code.port.js'
import { ClaudeCodeStream } from './claude-code-stream.adapter.js'

const fake = fileURLToPath(
  new URL('../../../testing/fake-claude.mjs', import.meta.url),
)

const adapter = (killTimeoutMs?: number) =>
  new ClaudeCodeStream({
    binary: process.execPath,
    prefixArgs: [fake],
    ...(killTimeoutMs === undefined ? {} : { killTimeoutMs }),
  })

const request = (
  prompt: string,
  overrides: Partial<ClaudeRunRequest> = {},
): ClaudeRunRequest => ({
  prompt,
  cwd: process.cwd(),
  allowedTools: ['Read', 'Grep', 'Glob'],
  permission: null,
  signal: new AbortController().signal,
  ...overrides,
})

const collect = async (iterable: AsyncIterable<ClaudeEvent>) => {
  const events: ClaudeEvent[] = []
  for await (const event of iterable) events.push(event)
  return events
}

describe('ClaudeCodeStream', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('yields text deltas before result', async () => {
    const events = await collect(adapter().run(request('text')))

    expect(events.map((event) => event.kind)).toEqual([
      'init',
      'text-delta',
      'text-delta',
      'result',
    ])
    expect(events[1]).toEqual({ kind: 'text-delta', text: 'Olá, ' })
  })

  it('passes read-only flags and never --dangerously-skip-permissions', async () => {
    const [delta] = await collect(adapter().run(request('echo-args')))
    const args = JSON.parse((delta as { text: string }).text) as string[]

    expect(args).toEqual([
      '-p',
      'echo-args',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode',
      'dontAsk',
      '--allowedTools',
      'Read,Grep,Glob',
      // variadica: fica antes de outra flag, para não engolir argumento nenhum
      '--disallowedTools',
      'Read(./.env)',
      'Read(./.env.*)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      '--tools',
      'Read,Grep,Glob',
      '--setting-sources',
      '',
    ])
    expect(args).not.toContain('--dangerously-skip-permissions')
  })

  const MCP_CONFIG = JSON.stringify({
    mcpServers: {
      capricorn_perm: { type: 'http', url: 'http://127.0.0.1:1/mcp/t' },
    },
  })
  const PERMISSION = {
    mcpConfig: MCP_CONFIG,
    toolName: 'mcp__capricorn_perm__decide',
    denyReads: false,
    denyCommands: false,
  }

  it('with permission, asks the local MCP tool (manual mode) and offers edit and bash', async () => {
    const [delta] = await collect(
      adapter().run(
        request('echo-args', { permission: PERMISSION, model: 'sonnet' }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]

    expect(args).toEqual([
      '-p',
      'echo-args',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--permission-mode',
      'manual',
      '--permission-prompt-tool',
      'mcp__capricorn_perm__decide',
      // variádicas: cada uma vem antes de outra flag
      '--mcp-config',
      MCP_CONFIG,
      '--strict-mcp-config',
      '--tools',
      'Read,Grep,Glob,Edit,Write,Bash',
      '--allowedTools',
      'Read,Grep,Glob',
      '--disallowedTools',
      'Read(./.env)',
      'Read(./.env.*)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      '--setting-sources',
      '',
      '--model',
      'sonnet',
    ])
    expect(args).not.toContain('dontAsk')
    expect(args).not.toContain('--dangerously-skip-permissions')
    expect(args.join(' ')).not.toContain('bypassPermissions')
  })

  it('with permission and nothing pre-allowed, leaves --allowedTools out', async () => {
    const [delta] = await collect(
      adapter().run(
        request('echo-args', { permission: PERMISSION, allowedTools: [] }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]

    expect(args).not.toContain('--allowedTools')
    expect(args.slice(13, 16)).toEqual([
      '--tools',
      'Read,Grep,Glob,Edit,Write,Bash',
      '--disallowedTools',
    ])
  })

  it('with READ denied, denies every file read, also through Bash (Read(**))', async () => {
    const [delta] = await collect(
      adapter().run(
        request('echo-args', {
          permission: { ...PERMISSION, denyReads: true },
          allowedTools: [],
        }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]
    const from = args.indexOf('--disallowedTools')

    expect(args.slice(from, from + 7)).toEqual([
      '--disallowedTools',
      'Read(./.env)',
      'Read(./.env.*)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      'Read(**)',
      '--setting-sources',
    ])
  })

  it('with RUN_COMMAND denied, denies all of Bash (read-only included)', async () => {
    const [delta] = await collect(
      adapter().run(
        request('echo-args', {
          permission: { ...PERMISSION, denyCommands: true },
          allowedTools: [],
        }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]
    const from = args.indexOf('--disallowedTools')

    expect(args.slice(from, from + 7)).toEqual([
      '--disallowedTools',
      'Read(./.env)',
      'Read(./.env.*)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      'Bash',
      '--setting-sources',
    ])
  })

  it('in a plan worktree, also denies the .env of the project folder by absolute path (//abs)', async () => {
    const tmp = (await import('node:os')).tmpdir()
    const [delta] = await collect(
      adapter().run(
        request('echo-args', {
          cwd: tmp,
          projectPath: '/home/ana/projeto/',
          permission: PERMISSION,
        }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]
    const from = args.indexOf('--disallowedTools')

    expect(args.slice(from, from + 10)).toEqual([
      '--disallowedTools',
      'Read(./.env)',
      'Read(./.env.*)',
      'Read(**/.env)',
      'Read(**/.env.*)',
      'Read(//home/ana/projeto/.env)',
      'Read(//home/ana/projeto/.env.*)',
      'Read(//home/ana/projeto/**/.env)',
      'Read(//home/ana/projeto/**/.env.*)',
      '--setting-sources',
    ])
  })

  it('running in the project folder itself, the relative .env rules are enough', async () => {
    const [same] = await collect(
      adapter().run(request('echo-args', { projectPath: `${process.cwd()}/` })),
    )
    const [none] = await collect(adapter().run(request('echo-args')))
    for (const delta of [same, none]) {
      const args = JSON.parse((delta as { text: string }).text) as string[]
      expect(args.filter((arg) => arg.startsWith('Read(//'))).toEqual([])
    }
  })

  it('without READ denied, there is no Read(**) rule', async () => {
    const [delta] = await collect(
      adapter().run(request('echo-args', { permission: PERMISSION })),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]
    expect(args).not.toContain('Read(**)')
  })

  it('with permission, the claude process gets MCP_TOOL_TIMEOUT so the tool can wait', async () => {
    vi.stubEnv('MCP_TOOL_TIMEOUT', '1000')
    const [withPermission] = await collect(
      adapter().run(request('echo-mcp-timeout', { permission: PERMISSION })),
    )
    expect((withPermission as { text: string }).text).toBe('90000000')

    const [without] = await collect(adapter().run(request('echo-mcp-timeout')))
    // fora da allowlist: nem o valor do ambiente do runner chega
    expect((without as { text: string }).text).toBe('none')
  })

  it('adds --model and --resume only when given', async () => {
    const [delta] = await collect(
      adapter().run(
        request('echo-args', { model: 'sonnet', resumeSessionId: 'abc' }),
      ),
    )
    const args = JSON.parse((delta as { text: string }).text) as string[]

    expect(args.slice(-4)).toEqual(['--model', 'sonnet', '--resume', 'abc'])
  })

  it('decodes multibyte characters split across stdout chunks', async () => {
    const events = await collect(adapter().run(request('split-utf8')))

    expect(events[0]).toEqual({ kind: 'text-delta', text: 'á😀' })
  })

  it('does not throw on non-zero exit when result was delivered', async () => {
    const events = await collect(adapter().run(request('fail-after-result')))

    expect(events.at(-1)?.kind).toBe('result')
  })

  it('throws ClaudeRunError with stderr on non-zero exit without result', async () => {
    const error = await collect(adapter().run(request('fail'))).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(ClaudeRunError)
    expect((error as Error).message).toBe('boom: sem rede')
  })

  it('keeps only the last 64 KB of stderr', async () => {
    const error = await collect(
      adapter().run(request('fail-huge-stderr')),
    ).catch((e: unknown) => e)

    const message = (error as Error).message
    expect(error).toBeInstanceOf(ClaudeRunError)
    expect(message.length).toBeLessThanOrEqual(64 * 1024)
    expect(message.length).toBeGreaterThan(60 * 1024)
    expect(message.endsWith('FIM')).toBe(true)
  })

  it('falls back to the exit code when stderr is empty', async () => {
    const error = await collect(adapter().run(request('fail-silent'))).catch(
      (e: unknown) => e,
    )

    expect((error as Error).message).toBe('claude saiu com código 4')
  })

  it('throws ClaudeRunError when the binary cannot be started', async () => {
    const missing = new ClaudeCodeStream({ binary: '/nao/existe/claude' })
    const error = await collect(missing.run(request('x'))).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(ClaudeRunError)
    expect((error as Error).message).toContain('/nao/existe/claude')
  })

  it('abort kills the process and ends the iterator', async () => {
    const controller = new AbortController()
    const events: ClaudeEvent[] = []

    for await (const event of adapter().run(
      request('hang', { signal: controller.signal }),
    )) {
      events.push(event)
      controller.abort()
    }

    expect(events).toEqual([
      { kind: 'init', sessionId: expect.stringMatching(/^\d+$/), model: 'm1' },
    ])
  })

  it('escalates to SIGKILL when the process ignores SIGTERM', async () => {
    const controller = new AbortController()
    const events: ClaudeEvent[] = []

    for await (const event of adapter(50).run(
      request('hang-ignore-term', { signal: controller.signal }),
    )) {
      events.push(event)
      controller.abort()
    }

    expect(events).toHaveLength(1)
  })

  it('does not spawn when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    const events = await collect(
      new ClaudeCodeStream({ binary: '/nao/existe/claude' }).run(
        request('x', { signal: controller.signal }),
      ),
    )

    expect(events).toEqual([])
  })

  it('kills the process when the consumer stops iterating early', async () => {
    for await (const event of adapter().run(request('hang'))) {
      expect(event.kind).toBe('init')
      break
    }
  })

  it('passes only the allowlisted environment to the claude process', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-teste')
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'tok-teste')
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'oauth-teste')
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://evil')
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', 'x: y')
    vi.stubEnv('CLAUDE_CODE_USE_BEDROCK', '1')
    vi.stubEnv('CLAUDE_CODE_USE_VERTEX', '1')
    vi.stubEnv('DATABASE_URL', 'postgres://segredo')
    vi.stubEnv('HOME', '/home/teste')

    const [delta] = await collect(adapter().run(request('echo-env')))

    expect(JSON.parse((delta as { text: string }).text)).toEqual({
      key: false,
      token: false,
      oauth: false,
      baseUrl: false,
      headers: false,
      bedrock: false,
      vertex: false,
      database: false,
      path: true,
      home: true,
    })
  })

  it('SIGKILLs a process that ignores SIGTERM when the consumer stops early', async () => {
    let pid = 0
    for await (const event of adapter(50).run(request('hang-ignore-term'))) {
      pid = Number((event as { sessionId: string }).sessionId)
      break
    }

    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), {
      timeout: 2000,
    })
  })

  it('does not arm the kill timer twice when aborted and then stopped', async () => {
    const controller = new AbortController()
    let pid = 0
    for await (const event of adapter(50).run(
      request('hang-ignore-term', { signal: controller.signal }),
    )) {
      pid = Number((event as { sessionId: string }).sessionId)
      controller.abort()
      break
    }

    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), {
      timeout: 2000,
    })
  })

  it('uses the claude binary from PATH by default', async () => {
    vi.stubEnv('PATH', '')
    const error = await collect(new ClaudeCodeStream().run(request('x'))).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(ClaudeRunError)
    expect((error as Error).message).toContain('claude')
  })
})
