import { describe, expect, it } from 'vitest'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import {
  claudeResult,
  FakeClaudeCode,
} from '../../../testing/fake-claude-code.js'
import {
  CLAUDE_READ_ONLY_TOOLS,
  type ClaudeToolEvent,
  createClaudeCodeTool,
} from './claude-code.tool.js'

const cwd = '/home/ana/projeto'

const recording = () => {
  const events: ClaudeToolEvent[] = []
  return { events, emit: (event: ClaudeToolEvent) => events.push(event) }
}

describe('createClaudeCodeTool', () => {
  it('is the claude_code tool with a zod object input', () => {
    const tool = createClaudeCodeTool(
      new FakeClaudeCode([]),
      cwd,
      'haiku',
      new AbortController().signal,
      () => {},
    )
    expect(tool.description).toContain('Claude Code')
    expect(tool.inputSchema.parse({ prompt: 'x' })).toEqual({ prompt: 'x' })
    expect(CLAUDE_READ_ONLY_TOOLS).toEqual(['Read', 'Grep', 'Glob'])
  })

  it('runs claude read-only in cwd with the given model and emits tool, delta and result events', async () => {
    const claude = new FakeClaudeCode([
      { kind: 'init', sessionId: 'sess-1', model: 'claude' },
      {
        kind: 'tool-use',
        id: 'u1',
        name: 'Read',
        input: { file_path: `${cwd}/package.json` },
      },
      { kind: 'tool-result', toolUseId: 'u1', isError: false },
      { kind: 'text-delta', text: 'Next.js' },
      claudeResult(),
    ])
    const signal = new AbortController().signal
    const { events, emit } = recording()

    const output = await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      signal,
      emit,
    ).execute({ prompt: 'Qual o framework?' })

    expect(claude.requests).toHaveLength(1)
    expect(claude.requests[0]).toMatchObject({
      prompt: 'Qual o framework?',
      cwd,
      // sem a pasta do projeto, ela é o próprio cwd
      projectPath: cwd,
      model: 'haiku',
      allowedTools: ['Read', 'Grep', 'Glob'],
      permission: null,
    })
    expect(claude.requests[0]!.signal.aborted).toBe(false)
    expect(events).toEqual([
      { kind: 'session', sessionId: 'sess-1' },
      { kind: 'tool', name: 'Read', summary: 'Lendo package.json' },
      { kind: 'delta', text: 'Next.js' },
      {
        kind: 'result',
        sessionId: 'sess-1',
        costUsd: 0.02,
        inputTokens: 100,
        outputTokens: 40,
      },
    ])
    expect(output).toBe('O projeto usa Next.js (apps/web/package.json).')
  })

  const session = {
    mcpConfig: '{"mcpServers":{}}',
    toolName: 'mcp__capricorn_perm__decide',
  }
  const levels = {
    READ: 'allow',
    EDIT: 'ask',
    RUN_COMMAND: 'allow',
    PUSH: 'ask',
    MERGE: 'deny',
  } as const

  it('with permission, passes the MCP tool to claude and pre-allows reads only when READ is allow', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    const run = (
      read: 'allow' | 'ask' | 'deny',
      command: 'allow' | 'ask' | 'deny' = 'allow',
    ) =>
      createClaudeCodeTool(
        claude,
        cwd,
        'haiku',
        new AbortController().signal,
        () => {},
        { session, levels: { ...levels, READ: read, RUN_COMMAND: command } },
      ).execute({ prompt: 'x' })

    await run('allow')
    await run('ask')
    await run('deny')
    await run('allow', 'deny')
    await run('allow', 'ask')

    expect(claude.requests.map((r) => [r.allowedTools, r.permission])).toEqual([
      [
        ['Read', 'Grep', 'Glob'],
        { ...session, denyReads: false, denyCommands: false },
      ],
      [[], { ...session, denyReads: false, denyCommands: false }],
      [[], { ...session, denyReads: true, denyCommands: false }],
      [
        ['Read', 'Grep', 'Glob'],
        { ...session, denyReads: false, denyCommands: true },
      ],
      [
        ['Read', 'Grep', 'Glob'],
        { ...session, denyReads: false, denyCommands: false },
      ],
    ])
  })

  it('only promises editing and commands when the run has permissions', () => {
    const tool = (permission: Parameters<typeof createClaudeCodeTool>[5]) =>
      createClaudeCodeTool(
        new FakeClaudeCode([]),
        cwd,
        'haiku',
        new AbortController().signal,
        () => {},
        permission,
      )
    const readOnly = tool(null).description
    const withPermission = tool({ session, levels }).description
    expect(readOnly).toContain('ler o projeto')
    expect(readOnly).not.toContain('editar')
    expect(withPermission).toContain('editar')
    expect(withPermission).toContain('rodar comandos')
  })

  it('summarizes edits and commands of claude', async () => {
    const claude = new FakeClaudeCode([
      {
        kind: 'tool-use',
        id: 'u1',
        name: 'Edit',
        input: { file_path: `${cwd}/src/a.ts` },
      },
      {
        kind: 'tool-use',
        id: 'u2',
        name: 'Bash',
        input: { command: 'npm test' },
      },
      claudeResult(),
    ])
    const { events, emit } = recording()
    await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      new AbortController().signal,
      emit,
      { session, levels },
    ).execute({ prompt: 'x' })
    expect(events.slice(0, 2)).toEqual([
      { kind: 'tool', name: 'Edit', summary: 'Editando src/a.ts' },
      { kind: 'tool', name: 'Bash', summary: 'Rodando npm test' },
    ])
  })

  it('passes the reply signal to claude', async () => {
    const controller = new AbortController()
    const claude = new FakeClaudeCode([claudeResult()], () => {
      controller.abort()
      return Promise.resolve()
    })
    await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      controller.signal,
      () => {},
    ).execute({ prompt: 'x' })
    expect(claude.requests[0]!.signal.aborted).toBe(true)
  })

  it('also stops claude when the MCP call is aborted', async () => {
    const call = new AbortController()
    const claude = new FakeClaudeCode([claudeResult()], () => {
      call.abort()
      return Promise.resolve()
    })
    const reply = new AbortController()
    await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      reply.signal,
      () => {},
    ).execute({ prompt: 'x' }, { abortSignal: call.signal })
    expect(claude.requests[0]!.signal.aborted).toBe(true)
    expect(reply.signal.aborted).toBe(false)
  })

  it('returns an empty text when claude stops without a result (abort)', async () => {
    const claude = new FakeClaudeCode([
      { kind: 'init', sessionId: 'sess-9', model: 'claude' },
    ])
    const { events, emit } = recording()
    const output = await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      new AbortController().signal,
      emit,
    ).execute({ prompt: 'x' })
    expect(output).toBe('')
    // a sessão já vem do `init`: a execução cancelada no meio ainda pode ser retomada
    expect(events).toEqual([{ kind: 'session', sessionId: 'sess-9' }])
  })

  it('only the first call of the run resumes the given session', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    const tool = createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      new AbortController().signal,
      () => {},
      null,
      'sess-old',
    )
    await tool.execute({ prompt: 'continue' })
    await tool.execute({ prompt: 'mais' })
    expect(claude.requests[0]!.resumeSessionId).toBe('sess-old')
    expect(claude.requests[1]).not.toHaveProperty('resumeSessionId')
  })

  it('in a plan worktree, every call carries the project folder (for the .env rules)', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    await createClaudeCodeTool(
      claude,
      '/wt/p1/login',
      'haiku',
      new AbortController().signal,
      () => {},
      null,
      null,
      cwd,
    ).execute({ prompt: 'x' })
    expect(claude.requests[0]).toMatchObject({
      cwd: '/wt/p1/login',
      projectPath: cwd,
    })
  })

  it('without a session to resume, no call resumes', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    await createClaudeCodeTool(
      claude,
      cwd,
      'haiku',
      new AbortController().signal,
      () => {},
    ).execute({ prompt: 'x' })
    expect(claude.requests[0]).not.toHaveProperty('resumeSessionId')
  })

  it('reports the cost and fails when claude ends with an error', async () => {
    const claude = new FakeClaudeCode([
      claudeResult({ ok: false, text: 'limite atingido' }),
    ])
    const { events, emit } = recording()
    await expect(
      createClaudeCodeTool(
        claude,
        cwd,
        'haiku',
        new AbortController().signal,
        emit,
      ).execute({ prompt: 'x' }),
    ).rejects.toThrow(new ClaudeRunError('limite atingido'))
    expect(events).toEqual([
      {
        kind: 'result',
        sessionId: 'sess-1',
        costUsd: 0.02,
        inputTokens: 100,
        outputTokens: 40,
      },
    ])
  })
})
