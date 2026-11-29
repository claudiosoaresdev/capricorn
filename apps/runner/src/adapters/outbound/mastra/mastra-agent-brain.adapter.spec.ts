import { Agent } from '@mastra/core/agent'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AgentBrief, AgentTool } from '@capricorn/agents'

import type {
  BrainChunk,
  ClaudeCodePermission,
} from '../../../application/ports/outbound/agent-brain.port.js'
import type { ClaudeCodePort } from '../../../application/ports/outbound/claude-code.port.js'
import { CAPRI_BRIEF } from '../../../testing/agent-brief.js'
import {
  claudeResult,
  FakeClaudeCode,
} from '../../../testing/fake-claude-code.js'
import {
  cliModel,
  scriptedModel,
  textStep,
} from '../../../testing/mock-model.js'
import type { AgentModelRequest } from './agent-model.js'
import { MastraAgentBrain } from './mastra-agent-brain.adapter.js'

const cwd = '/home/ana/projeto'

const collect = async (iterable: AsyncIterable<BrainChunk>) => {
  const chunks: BrainChunk[] = []
  for await (const chunk of iterable) chunks.push(chunk)
  return chunks
}

const input = (
  overrides: {
    text?: string
    signal?: AbortSignal
    brief?: AgentBrief
    permission?: ClaudeCodePermission
    tools?: readonly AgentTool[]
    resumeSessionId?: string | null
  } = {},
) => ({
  agentId: 'agent-1',
  brief: overrides.brief ?? CAPRI_BRIEF,
  cwd,
  text: overrides.text ?? 'Qual o framework?',
  history: [
    { role: 'person' as const, text: 'oi' },
    { role: 'agent' as const, text: 'Olá! Sou a Capri.' },
  ],
  permission: overrides.permission ?? null,
  signal: overrides.signal ?? new AbortController().signal,
  tools: overrides.tools ?? [],
  squadMembers: [
    { agentId: 'a2', name: 'Iara' },
    { agentId: 'a3', name: 'Bento' },
  ],
  squads: [{ id: 's1' }],
  resumeSessionId: overrides.resumeSessionId ?? null,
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

  it('streams text chunks in order, with the brain cost and tokens', async () => {
    const model = scriptedModel([
      textStep(['Olá, ', 'tudo ', 'bem?'], undefined, 0.003),
    ])
    const createModel = vi.fn((_request: AgentModelRequest) => model)
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), createModel)

    const chunks = await collect(brain.reply(input({ text: 'Tudo bem?' })))

    expect(createModel).toHaveBeenCalledWith({
      cwd,
      brief: CAPRI_BRIEF,
      tools: {
        claude_code: expect.objectContaining({ execute: expect.any(Function) }),
        update_profile: expect.objectContaining({
          execute: expect.any(Function),
        }),
      },
    })
    expect(chunks).toEqual([
      { kind: 'text', text: 'Olá, ' },
      { kind: 'text', text: 'tudo ' },
      { kind: 'text', text: 'bem?' },
      {
        kind: 'done',
        text: 'Olá, tudo bem?',
        costUsd: 0.003,
        inputTokens: 10,
        outputTokens: 5,
      },
    ])
    const prompt = model.doStreamCalls[0]!.prompt
    // a persona vai como system prompt do Claude Code, não repetida no prompt
    expect(prompt.map((m) => [m.role, promptText(m.content)])).toEqual([
      ['user', 'oi'],
      ['assistant', 'Olá! Sou a Capri.'],
      ['user', 'Tudo bem?'],
    ])
    expect(model.doStreamCalls[0]!.tools ?? []).toEqual([])
  })

  it('tool call through the MCP bridge emits tool chunks in place and sums costs and tokens', async () => {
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
    // no CLI de verdade a tool roda bem depois do texto anterior já ter chegado ao chat
    let textShown!: () => void
    const shown = new Promise<void>((resolve) => (textShown = resolve))
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        before: ['Vou ler o projeto. '],
        callTool: async () => {
          await shown
          return request.tools.claude_code.execute({
            prompt: 'Qual o framework do projeto?',
          })
        },
        after: ['Usa Next.js (apps/web/package.json).'],
        costUsd: 0.01,
      }),
    )

    const chunks: BrainChunk[] = []
    for await (const chunk of brain.reply(input())) {
      chunks.push(chunk)
      if (chunk.kind === 'text') textShown()
    }

    expect(claude.requests).toHaveLength(1)
    expect(claude.requests[0]).toMatchObject({
      prompt: 'Qual o framework do projeto?',
      cwd,
      allowedTools: ['Read', 'Grep', 'Glob'],
    })
    expect(chunks).toEqual([
      { kind: 'text', text: 'Vou ler o projeto. ' },
      { kind: 'tool', name: 'Read', summary: 'Lendo apps/web/package.json' },
      { kind: 'text', text: 'Usa Next.js (apps/web/package.json).' },
      {
        kind: 'done',
        text: 'Vou ler o projeto. Usa Next.js (apps/web/package.json).',
        sessionId: 'sess-1',
        costUsd: 0.03,
        inputTokens: 110,
        outputTokens: 45,
      },
    ])
  })

  it('claude_code tool runs with --model from workModelId', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        callTool: () => request.tools.claude_code.execute({ prompt: 'x' }),
        after: ['ok'],
      }),
    )

    await collect(
      brain.reply(
        input({
          brief: {
            ...CAPRI_BRIEF,
            modelId: 'opus-5.5',
            workModelId: 'haiku-5.5',
          },
        }),
      ),
    )

    expect(claude.requests).toHaveLength(1)
    expect(claude.requests[0]!.model).toBe('haiku')
  })

  it('claude_code tool asks through the permission of the run', async () => {
    const permission: ClaudeCodePermission = {
      session: { mcpConfig: '{}', toolName: 'mcp__capricorn_perm__decide' },
      levels: {
        READ: 'ask',
        EDIT: 'ask',
        RUN_COMMAND: 'allow',
        PUSH: 'ask',
        MERGE: 'deny',
      },
    }
    const claude = new FakeClaudeCode([claudeResult()])
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        callTool: () => request.tools.claude_code.execute({ prompt: 'x' }),
        after: ['ok'],
      }),
    )

    await collect(
      brain.reply({ ...input({ permission }), projectPath: '/home/ana/app' }),
    )

    expect(claude.requests[0]).toMatchObject({
      projectPath: '/home/ana/app',
      permission: {
        ...permission.session,
        denyReads: false,
        denyCommands: false,
      },
      allowedTools: [],
    })
  })

  it('propose_hire exists only for a brief with hiring and emits an approval chunk', async () => {
    const proposal = {
      roleId: 'marketing.copywriter',
      squad: { id: 's1' },
      reason: 'Falta redator',
    }
    let output: unknown
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), (request) =>
      cliModel({
        before: ['Vou pedir. '],
        callTool: async () => {
          output = await request.tools.propose_hire?.execute({
            roleId: proposal.roleId,
            squadId: 's1',
            reason: proposal.reason,
          })
        },
        after: ['Enviado.'],
      }),
    )
    const chunks = await collect(
      brain.reply(
        input({ brief: { ...CAPRI_BRIEF, hiring: { roles: [], squads: [] } } }),
      ),
    )
    expect(output).toMatch(/^Pedido de contratação enviado/)
    expect(chunks.filter((c) => c.kind === 'approval')).toEqual([
      { kind: 'approval', proposal },
    ])
    expect(chunks.at(-1)).not.toHaveProperty('error')
  })

  it('exposes only the requested agent tools, next to claude_code and update_profile', async () => {
    const createModel = vi.fn((_request: AgentModelRequest) =>
      scriptedModel([textStep(['ok'])]),
    )
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), createModel)

    await collect(
      brain.reply(input({ tools: ['assign_subtasks', 'feed_post'] })),
    )

    expect(Object.keys(createModel.mock.calls[0]![0].tools).sort()).toEqual([
      'assign_subtasks',
      'claude_code',
      'feed_post',
      'update_profile',
    ])
  })

  it('without propose_plan in tools the Capri cannot propose a plan', async () => {
    const createModel = vi.fn((_request: AgentModelRequest) =>
      scriptedModel([textStep(['ok'])]),
    )
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), createModel)
    const planning = { squads: [] }

    await collect(brain.reply(input({ brief: { ...CAPRI_BRIEF, planning } })))

    expect(createModel.mock.calls[0]![0].tools).not.toHaveProperty(
      'propose_plan',
    )
  })

  it('plan, feed, subtasks and completion chunks come out before done', async () => {
    const outputs: unknown[] = []
    const plan = {
      title: 'Página de preços',
      summary: '',
      estimateUsd: 1,
      estimateMinutes: 30,
      tasks: [
        {
          n: 1,
          title: 'Layout',
          acceptance: 'ok',
          squadId: 's1',
          dependsOn: [],
        },
      ],
    }
    // no CLI de verdade as tools rodam depois de o texto anterior chegar
    let textShown!: () => void
    const shown = new Promise<void>((resolve) => (textShown = resolve))
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), (request) =>
      cliModel({
        before: ['Vou registrar. '],
        callTool: async () => {
          await shown
          const { tools } = request
          outputs.push(
            await tools.propose_plan?.execute(plan),
            // squad fora da lista: recusado, nada sai
            await tools.propose_plan?.execute({
              ...plan,
              tasks: [{ ...plan.tasks[0]!, squadId: 'outro' }],
            }),
            await tools.feed_post?.execute({ kind: 'message', text: 'Oi' }),
            // responsável fora do squad: recusado, nada sai
            await tools.assign_subtasks?.execute({
              subtasks: [{ title: 'X', detail: '', assigneeId: 'a9' }],
            }),
            await tools.assign_subtasks?.execute({
              subtasks: [{ title: 'Layout', detail: '', assigneeId: 'a2' }],
            }),
            await tools.complete_task?.execute({ outcome: 'done', note: '' }),
          )
        },
        after: ['Feito.'],
      }),
    )

    const chunks: BrainChunk[] = []
    for await (const chunk of brain.reply(
      input({
        tools: [
          'propose_plan',
          'feed_post',
          'assign_subtasks',
          'complete_task',
        ],
      }),
    )) {
      chunks.push(chunk)
      if (chunk.kind === 'text') textShown()
    }

    expect(outputs[0]).toMatch(/^Plano enviado/)
    expect(outputs[1]).toMatch(/^Plano não enviado/)
    expect(outputs[3]).toBe(
      'Subtarefas não enviadas: a9 não é do squad. Pode receber: a2, a3.',
    )
    expect(chunks.map((c) => c.kind)).toEqual([
      'text',
      'plan',
      'feed',
      'subtasks',
      'completion',
      'text',
      'done',
    ])
    expect(chunks.slice(1, 5)).toEqual([
      { kind: 'plan', proposal: plan },
      {
        kind: 'feed',
        post: { kind: 'message', text: 'Oi', targetSquadId: null },
      },
      {
        kind: 'subtasks',
        subtasks: [{ title: 'Layout', detail: '', assigneeId: 'a2' }],
      },
      { kind: 'completion', outcome: 'done', note: '' },
    ])
  })

  it('resumeSessionId goes only in the first claude_code run', async () => {
    const claude = new FakeClaudeCode([claudeResult()])
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        callTool: async () => {
          await request.tools.claude_code.execute({ prompt: 'continue' })
          await request.tools.claude_code.execute({ prompt: 'de novo' })
        },
        after: ['ok'],
      }),
    )

    await collect(brain.reply(input({ resumeSessionId: 'sess-old' })))

    expect(claude.requests.map((r) => r.resumeSessionId)).toEqual([
      'sess-old',
      undefined,
    ])
  })

  it('done keeps the session of init when claude_code is aborted mid-run', async () => {
    const controller = new AbortController()
    // o Claude Code começou (init) e a execução foi cancelada antes do resultado
    const claude: ClaudeCodePort = {
      async *run() {
        yield { kind: 'init', sessionId: 'sess-cut', model: 'claude' }
        controller.abort()
      },
    }
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        callTool: () =>
          request.tools.claude_code.execute({ prompt: 'procure x' }),
        after: ['não deveria aparecer'],
      }),
    )

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(chunks).toEqual([
      expect.objectContaining({
        kind: 'done',
        sessionId: 'sess-cut',
        error: 'Resposta cancelada',
      }),
    ])
  })

  it('update_profile emits profile chunk; invalid input returns error text', async () => {
    const outputs: unknown[] = []
    const profile = {
      company: ['Vende cursos online'],
      people: ['Ana prefere respostas curtas'],
      work: ['Cuida do site'],
    }
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), (request) =>
      cliModel({
        before: ['Anotado. '],
        callTool: async () => {
          outputs.push(
            await request.tools.update_profile.execute({
              company: [],
              people: [],
              work: ['x'.repeat(201)],
            }),
          )
          outputs.push(await request.tools.update_profile.execute(profile))
        },
        after: ['Pronto.'],
      }),
    )

    const chunks = await collect(brain.reply(input()))

    expect(outputs[0]).toMatch(/^Perfil não atualizado: /)
    expect(outputs[1]).toBe('Perfil atualizado.')
    // só o perfil válido vira chunk, uma vez, antes do `done` (que segue sem erro)
    expect(chunks.filter((c) => c.kind === 'profile')).toEqual([
      { kind: 'profile', profile },
    ])
    expect(chunks.at(-1)).toMatchObject({
      kind: 'done',
      text: 'Anotado. Pronto.',
    })
    expect(chunks.at(-1)).not.toHaveProperty('error')
  })

  it('unknown model in the brief yields done with the error', async () => {
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([textStep(['x'])]),
    )

    const chunks = await collect(
      brain.reply(input({ brief: { ...CAPRI_BRIEF, workModelId: 'gpt-9' } })),
    )

    expect(chunks).toEqual([
      expect.objectContaining({
        kind: 'done',
        error: 'Falha ao gerar a resposta: Modelo desconhecido: gpt-9',
      }),
    ])
  })

  it('failed claude run still counts its cost and lets the brain answer', async () => {
    const claude = new FakeClaudeCode([
      claudeResult({ ok: false, text: 'limite atingido', sessionId: 'sess-3' }),
    ])
    const brain = new MastraAgentBrain(claude, (request) =>
      cliModel({
        callTool: () => request.tools.claude_code.execute({ prompt: 'x' }),
        after: ['Não consegui ler agora.'],
      }),
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks.at(-1)).toEqual({
      kind: 'done',
      text: 'Não consegui ler agora.',
      sessionId: 'sess-3',
      costUsd: 0.02,
      inputTokens: 110,
      outputTokens: 45,
    })
  })

  it('abort stops claude via signal and ends as cancelled', async () => {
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
    let calls = 0
    const brain = new MastraAgentBrain(claude, (request) => {
      calls += 1
      return cliModel({
        callTool: () =>
          request.tools.claude_code.execute({ prompt: 'procure x' }),
        after: ['não deveria aparecer'],
      })
    })

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(seen?.aborted).toBe(true)
    expect(chunks.filter((c) => c.kind !== 'done')).toEqual([])
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Resposta cancelada',
    })
    expect(calls).toBe(1)
  })

  it('model failure yields done with the error', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([
        [
          { type: 'stream-start', warnings: [] },
          { type: 'error', error: new Error('Claude Code não está logado') },
        ],
      ]),
    )

    const chunks = await collect(brain.reply(input()))

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Falha ao gerar a resposta: Claude Code não está logado',
    })
    errorLog.mockRestore()
  })

  it('model error after abort ends as cancelled', async () => {
    const controller = new AbortController()
    // o provider encerra o CLI no abort e o Mastra pode repassar isso como `error`
    vi.spyOn(Agent.prototype, 'stream').mockResolvedValue({
      fullStream: (async function* () {
        controller.abort()
        yield {
          type: 'error',
          payload: { error: new Error('processo do claude encerrado') },
        }
      })(),
    } as never)
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([textStep(['x'])]),
    )

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(chunks).toEqual([
      {
        kind: 'done',
        text: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        error: 'Resposta cancelada',
      },
    ])
  })

  it('stops the model and the tool when the consumer stops reading', async () => {
    let request: AgentModelRequest | undefined
    const reply = new AbortController()
    const claude = new FakeClaudeCode([])
    const model = scriptedModel([textStep(['um ', 'dois'])])
    const brain = new MastraAgentBrain(claude, (req) => {
      request = req
      return model
    })

    for await (const chunk of brain.reply(input({ signal: reply.signal }))) {
      expect(chunk.kind).toBe('text')
      break // ex.: o envio para a nuvem falhou
    }

    expect(model.doStreamCalls[0]!.abortSignal?.aborted).toBe(true)
    // a tool desta resposta usa o mesmo sinal local, já abortado
    await request!.tools.claude_code.execute({ prompt: 'x' })
    expect(claude.requests[0]!.signal.aborted).toBe(true)
    expect(reply.signal.aborted).toBe(false)
  })

  it('a reply already cancelled ends as cancelled without text', async () => {
    const controller = new AbortController()
    controller.abort()
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([textStep(['não deveria aparecer'])]),
    )

    const chunks = await collect(
      brain.reply(input({ signal: controller.signal })),
    )

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Resposta cancelada',
    })
  })

  it('non-Error failures are stringified', async () => {
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () => {
      // simula uma lib que lança algo que não é Error
      throw 'sem modelo' as unknown as Error
    })

    const chunks = await collect(brain.reply(input()))

    expect(chunks[0]).toMatchObject({
      kind: 'done',
      error: 'Falha ao gerar a resposta: sem modelo',
    })
  })

  it('unexpected failure before streaming yields done with the error', async () => {
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () => {
      throw new Error('modelo inválido')
    })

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

  it('stream that throws mid-iteration still ends with a single done', async () => {
    throwingStream()
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([textStep(['x'])]),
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
    const brain = new MastraAgentBrain(new FakeClaudeCode([]), () =>
      scriptedModel([textStep(['x'])]),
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

  it('ignores tool events that arrive after the stream ended', async () => {
    let late: (() => Promise<unknown>) | undefined
    const claude = new FakeClaudeCode([
      { kind: 'tool-use', id: 'u1', name: 'Glob', input: { pattern: '*' } },
      claudeResult(),
    ])
    const brain = new MastraAgentBrain(claude, (request) => {
      late = () => request.tools.claude_code.execute({ prompt: 'tarde' })
      return scriptedModel([textStep(['ok'])])
    })

    const chunks = await collect(brain.reply(input()))
    await late!()

    expect(chunks.map((c) => c.kind)).toEqual(['text', 'done'])
    expect(chunks.at(-1)).not.toHaveProperty('sessionId')
  })
})
