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
  it('is the read-only claude_code tool with a zod object input', () => {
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
      model: 'haiku',
      allowedTools: ['Read', 'Grep', 'Glob'],
    })
    expect(claude.requests[0]!.signal.aborted).toBe(false)
    expect(events).toEqual([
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
    expect(events).toEqual([])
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
