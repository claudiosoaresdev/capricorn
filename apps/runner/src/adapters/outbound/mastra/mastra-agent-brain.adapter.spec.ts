import { Agent } from '@mastra/core/agent'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { BrainChunk } from '../../../application/ports/outbound/agent-brain.port.js'
import type {
  KeyName,
  KeyVaultPort,
} from '../../../application/ports/outbound/key-vault.port.js'
import {
  claudeResult,
  FakeClaudeCode,
} from '../../../testing/fake-claude-code.js'
import {
  scriptedModel,
  textStep,
  toolCallStep,
} from '../../../testing/mock-model.js'
import {
  ANTHROPIC_KEY_REQUIRED,
  MastraAgentBrain,
} from './mastra-agent-brain.adapter.js'

const cwd = '/home/ana/projeto'

const vault = (anthropic?: string): KeyVaultPort => ({
  get: (name: KeyName) =>
    Promise.resolve(name === 'anthropic' ? anthropic : undefined),
  set: () => Promise.resolve(),
})

const collect = async (iterable: AsyncIterable<BrainChunk>) => {
  const chunks: BrainChunk[] = []
  for await (const chunk of iterable) chunks.push(chunk)
  return chunks
}

const input = (overrides: { text?: string; signal?: AbortSignal } = {}) => ({
  agentId: 'agent-1',
  cwd,
  text: overrides.text ?? 'Qual o framework?',
  history: [
    { role: 'person' as const, text: 'oi' },
    { role: 'agent' as const, text: 'Olá! Sou a Capri.' },
  ],
  signal: overrides.signal ?? new AbortController().signal,
})

const promptText = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : (content as { text?: string }[]).map((p) => p.text ?? '').join('')

/** Faz a iteração do `fullStream` lançar depois de um pedaço de texto. */
const throwingStream = (onThrow: () => void = () => {}) =>
  vi.spyOn(Agent.prototype, 'stream').mockResolvedValue({
    fullStream: (async function* () {
      yield { type: 'text-delta', payload: { id: 't', text: 'Parcial' } }
      onThrow()
      throw new Error('stream quebrou')
    })(),
  } as never)

describe('MastraAgentBrain', () => {
  afterEach(() => vi.restoreAllMocks())

  it('streams text chunks in order', async () => {
    const model = scriptedModel([textStep(['Olá, ', 'tudo ', 'bem?'])])
    const createModel = vi.fn(() => model)
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      createModel,
    )

    const chunks = await collect(brain.reply(input({ text: 'Tudo bem?' })))

    expect(createModel).toHaveBeenCalledWith('sk-ant-test')
    expect(chunks).toEqual([
      { kind: 'text', text: 'Olá, ' },
      { kind: 'text', text: 'tudo ' },
      { kind: 'text', text: 'bem?' },
      {
        kind: 'done',
        text: 'Olá, tudo bem?',
        costUsd: 0,
        inputTokens: 10,
        outputTokens: 5,
      },
    ])
    const prompt = model.doStreamCalls[0]!.prompt
    expect(prompt.map((m) => [m.role, promptText(m.content)])).toEqual([
      ['system', expect.stringContaining('Capri')],
      ['user', 'oi'],
      ['assistant', 'Olá! Sou a Capri.'],
      ['user', 'Tudo bem?'],
    ])
  })

  it('tool call emits a tool chunk with summary before done', async () => {
    const claude = new FakeClaudeCode([
      { kind: 'init', sessionId: 'sess-1', model: 'claude' },
      {
        kind: 'tool-use',
        id: 'u1',
        name: 'Read',
        input: { file_path: `${cwd}/apps/web/package.json` },
      },
      { kind: 'text-delta', text: 'Next.js' },
      claudeResult(),
    ])
    const model = scriptedModel([
      toolCallStep('Qual o framework do projeto?'),
      textStep(['Usa Next.js (apps/web/package.json).']),
    ])
    const brain = new MastraAgentBrain(
      claude,
      vault('sk-ant-test'),
      () => model,
    )

    const chunks = await collect(brain.reply(input()))

    expect(claude.requests).toHaveLength(1)
    expect(claude.requests[0]).toMatchObject({
      prompt: 'Qual o framework do projeto?',
      cwd,
      allowedTools: ['Read', 'Grep', 'Glob'],
    })
    expect(chunks).toEqual([
      { kind: 'tool', name: 'Read', summary: 'Lendo apps/web/package.json' },
      { kind: 'text', text: 'Usa Next.js (apps/web/package.json).' },
      {
        kind: 'done',
        text: 'Usa Next.js (apps/web/package.json).',
        sessionId: 'sess-1',
        costUsd: 0.02,
        inputTokens: 120,
        outputTokens: 50,
      },
    ])
  })

  it('missing anthropic key yields done with pt-BR error', async () => {
    const createModel = vi.fn(() => scriptedModel([textStep(['x'])]))
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault(undefined),
      createModel,
    )

    const chunks = await collect(brain.reply(input()))

    expect(ANTHROPIC_KEY_REQUIRED).toBe(
      'Configure a chave da Anthropic: capricorn-runner keys set anthropic',
    )
    expect(chunks).toEqual([
      {
        kind: 'done',
        text: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        error: ANTHROPIC_KEY_REQUIRED,
      },
    ])
    expect(createModel).not.toHaveBeenCalled()
  })

  it('abort stops claude via signal', async () => {
    const controller = new AbortController()
    let seen: AbortSignal | undefined
    const claude = new FakeClaudeCode(
      [
        { kind: 'init', sessionId: 'sess-2', model: 'claude' },
        { kind: 'tool-use', id: 'u1', name: 'Grep', input: { pattern: 'x' } },
        claudeResult(),
      ],
      (req) => {
        seen = req.signal
        controller.abort()
        return Promise.resolve()
      },
    )
    const model = scriptedModel([
      toolCallStep('procure x'),
      textStep(['não deveria aparecer']),
    ])
    const brain = new MastraAgentBrain(
      claude,
      vault('sk-ant-test'),
      () => model,
    )

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(seen).toBe(controller.signal)
    expect(seen?.aborted).toBe(true)
    expect(chunks.filter((c) => c.kind !== 'done')).toEqual([])
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Resposta cancelada',
    })
    expect(model.doStreamCalls).toHaveLength(1)
  })

  it('model failure yields done with the error', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      () =>
        scriptedModel([
          [
            { type: 'stream-start', warnings: [] },
            { type: 'error', error: new Error('invalid x-api-key') },
          ],
        ]),
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Falha ao gerar a resposta: invalid x-api-key',
    })
    errorLog.mockRestore()
  })

  it('non-Error failures are stringified', async () => {
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      () => {
        // simula uma lib que lança algo que não é Error
        throw 'sem modelo' as unknown as Error
      },
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Falha ao gerar a resposta: sem modelo',
    })
  })

  it('unexpected failure before streaming yields done with the error', async () => {
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      () => {
        throw new Error('modelo inválido')
      },
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks).toEqual([
      {
        kind: 'done',
        text: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        error: 'Falha ao gerar a resposta: modelo inválido',
      },
    ])
  })

  it('keychain failure yields done with the error', async () => {
    const createModel = vi.fn(() => scriptedModel([textStep(['x'])]))
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      {
        get: () => Promise.reject(new Error('acesso ao keychain negado')),
        set: () => Promise.resolve(),
      },
      createModel,
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks).toEqual([
      {
        kind: 'done',
        text: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        error: 'Falha ao gerar a resposta: acesso ao keychain negado',
      },
    ])
    expect(createModel).not.toHaveBeenCalled()
  })

  it('stream that throws mid-iteration still ends with a single done', async () => {
    throwingStream()
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      () => scriptedModel([textStep(['x'])]),
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks).toEqual([
      { kind: 'text', text: 'Parcial' },
      {
        kind: 'done',
        text: 'Parcial',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        error: 'Falha ao gerar a resposta: stream quebrou',
      },
    ])
  })

  it('stream that throws after abort ends as cancelled', async () => {
    const controller = new AbortController()
    throwingStream(() => controller.abort())
    const brain = new MastraAgentBrain(
      new FakeClaudeCode([]),
      vault('sk-ant-test'),
      () => scriptedModel([textStep(['x'])]),
    )

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(chunks.at(-1)).toMatchObject({
      kind: 'done',
      text: 'Parcial',
      error: 'Resposta cancelada',
    })
    expect(chunks.filter((c) => c.kind === 'done')).toHaveLength(1)
  })
})
