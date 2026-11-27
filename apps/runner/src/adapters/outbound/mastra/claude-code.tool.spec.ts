import { describe, expect, it } from 'vitest'

import { ClaudeRunError } from '../../../application/claude-errors.js'
import {
  claudeResult,
  FakeClaudeCode,
} from '../../../testing/fake-claude-code.js'
import {
  CLAUDE_READ_ONLY_TOOLS,
  createClaudeCodeTool,
} from './claude-code.tool.js'

const cwd = '/home/ana/projeto'

const recordingWriter = () => {
  const chunks: unknown[] = []
  return {
    chunks,
    writer: {
      custom: (chunk: unknown) => {
        chunks.push(chunk)
        return Promise.resolve()
      },
    },
  }
}

const execute = (
  tool: ReturnType<typeof createClaudeCodeTool>,
  prompt: string,
  context: unknown,
) => tool.execute!({ prompt }, context as never)

describe('createClaudeCodeTool', () => {
  it('is the read-only claude_code tool', () => {
    const tool = createClaudeCodeTool(
      new FakeClaudeCode([]),
      cwd,
      new AbortController().signal,
    )
    expect(tool.id).toBe('claude_code')
    expect(CLAUDE_READ_ONLY_TOOLS).toEqual(['Read', 'Grep', 'Glob'])
  })

  it('runs claude read-only in cwd and streams tool, delta and result chunks', async () => {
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
    const { chunks, writer } = recordingWriter()

    const output = await execute(
      createClaudeCodeTool(claude, cwd, signal),
      'Qual o framework?',
      { writer },
    )

    expect(claude.requests).toEqual([
      {
        prompt: 'Qual o framework?',
        cwd,
        allowedTools: ['Read', 'Grep', 'Glob'],
        signal,
      },
    ])
    expect(chunks).toEqual([
      {
        type: 'data-claude-tool',
        data: { name: 'Read', summary: 'Lendo package.json' },
        transient: true,
      },
      {
        type: 'data-claude-delta',
        data: { text: 'Next.js' },
        transient: true,
      },
      {
        type: 'data-claude-result',
        data: {
          sessionId: 'sess-1',
          costUsd: 0.02,
          inputTokens: 100,
          outputTokens: 40,
        },
        transient: true,
      },
    ])
    expect(output).toEqual({
      text: 'O projeto usa Next.js (apps/web/package.json).',
      sessionId: 'sess-1',
    })
  })

  it('works without a stream writer', async () => {
    const claude = new FakeClaudeCode([
      { kind: 'tool-use', id: 'u1', name: 'Glob', input: { pattern: '*.ts' } },
      { kind: 'text-delta', text: 'a' },
      claudeResult({ text: 'ok' }),
    ])
    const output = await execute(
      createClaudeCodeTool(claude, cwd, new AbortController().signal),
      'x',
      {},
    )
    expect(output).toEqual({ text: 'ok', sessionId: 'sess-1' })
  })

  it('returns what it has when claude stops without a result (abort)', async () => {
    const claude = new FakeClaudeCode([
      { kind: 'init', sessionId: 'sess-9', model: 'claude' },
    ])
    const output = await execute(
      createClaudeCodeTool(claude, cwd, new AbortController().signal),
      'x',
      {},
    )
    expect(output).toEqual({ text: '', sessionId: 'sess-9' })

    const silent = await execute(
      createClaudeCodeTool(
        new FakeClaudeCode([]),
        cwd,
        new AbortController().signal,
      ),
      'x',
      {},
    )
    expect(silent).toEqual({ text: '', sessionId: '' })
  })

  it('reports the cost and fails when claude ends with an error', async () => {
    const claude = new FakeClaudeCode([
      claudeResult({ ok: false, text: 'limite atingido' }),
    ])
    const { chunks, writer } = recordingWriter()
    await expect(
      execute(
        createClaudeCodeTool(claude, cwd, new AbortController().signal),
        'x',
        { writer },
      ),
    ).rejects.toThrow(new ClaudeRunError('limite atingido'))
    expect(chunks).toHaveLength(1)
  })
})
