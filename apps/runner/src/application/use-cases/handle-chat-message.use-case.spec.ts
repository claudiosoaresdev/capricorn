import { describe, expect, it } from 'vitest'

import type { ChatMessageCommand } from '@capricorn/agents'

import type { RunnerConfig } from '../../domain/runner-config.js'
import { CAPRI_BRIEF } from '../../testing/agent-brief.js'
import { CLAUDE_LOGIN_REQUIRED } from '../claude-errors.js'
import type {
  AgentBrainPort,
  AgentReplyInput,
  BrainChunk,
} from '../ports/outbound/agent-brain.port.js'
import type { OutboxEventPayload } from '../ports/outbound/cloud-link.port.js'
import { RunRegistry } from '../run-registry.js'
import { CancelRun } from './cancel-run.use-case.js'
import {
  HandleChatMessage,
  PROJECT_NOT_HERE,
  REPLY_FAILED,
} from './handle-chat-message.use-case.js'

const config: RunnerConfig = {
  apiUrl: 'http://localhost:3333',
  runnerId: 'runner-1',
  projects: [{ projectId: 'p1', companyId: 'c1', path: '/home/ana/projeto' }],
}

const message = (
  runId: string,
  overrides: Partial<ChatMessageCommand['payload']> = {},
): ChatMessageCommand => ({
  id: `cmd-${runId}`,
  type: 'chat.message',
  payload: {
    type: 'chat.message',
    runId,
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: 'chat-1',
    text: 'Qual o framework?',
    history: [{ role: 'person', text: 'oi' }],
    agent: { ...CAPRI_BRIEF, agentId: 'agent-1' },
    ...overrides,
  },
})

const done = (
  overrides: Partial<Extract<BrainChunk, { kind: 'done' }>> = {},
): BrainChunk => ({
  kind: 'done',
  text: 'É Next.js.',
  costUsd: 0.01,
  inputTokens: 10,
  outputTokens: 5,
  ...overrides,
})

/** Promessa que o teste resolve na mão. */
const gate = () => {
  let open!: () => void
  const promise = new Promise<void>((resolve) => (open = resolve))
  return { promise, open }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

type Script = (input: AgentReplyInput) => AsyncIterable<BrainChunk>

const setup = (
  options: {
    script?: Script
    loggedIn?: boolean | (() => Promise<boolean>)
    limit?: number
  } = {},
) => {
  const events: OutboxEventPayload[] = []
  const inputs: AgentReplyInput[] = []
  const script: Script =
    options.script ??
    async function* () {
      yield { kind: 'text', text: 'É ' }
      yield { kind: 'tool', name: 'Read', summary: 'Lendo package.json' }
      yield { kind: 'text', text: 'Next.js.' }
      yield done({ sessionId: 's1' })
    }
  const brain: AgentBrainPort = {
    reply: (input) => {
      inputs.push(input)
      return script(input)
    },
  }
  const loggedIn = options.loggedIn ?? true
  const runs = new RunRegistry(options.limit)
  const handle = new HandleChatMessage({
    brain,
    claudeAuth: {
      isLoggedIn:
        typeof loggedIn === 'function'
          ? loggedIn
          : () => Promise.resolve(loggedIn),
    },
    config: {
      load: () => Promise.resolve(config),
      save: () => Promise.resolve(),
    },
    link: { send: (event) => events.push(event) },
    runs,
  })
  const cancel = new CancelRun(runs)
  const of = (runId: string) =>
    events.filter((event) => 'runId' in event && event.runId === runId)
  return { handle, cancel, events, inputs, of, runs }
}

describe('HandleChatMessage', () => {
  it('emits started, deltas with increasing seq, finished', async () => {
    const { handle, events, inputs } = setup()

    await handle.execute(message('r1'))

    expect(events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: 'É ' },
      {
        type: 'run.tool',
        runId: 'r1',
        seq: 2,
        name: 'Read',
        summary: 'Lendo package.json',
      },
      { type: 'run.delta', runId: 'r1', seq: 3, text: 'Next.js.' },
      {
        type: 'run.finished',
        runId: 'r1',
        seq: 4,
        status: 'completed',
        text: 'É Next.js.',
        sessionId: 's1',
        costUsd: 0.01,
        inputTokens: 10,
        outputTokens: 5,
      },
    ])
    expect(inputs[0]).toMatchObject({
      agentId: 'agent-1',
      cwd: '/home/ana/projeto',
      text: 'Qual o framework?',
      history: [{ role: 'person', text: 'oi' }],
      brief: { ...CAPRI_BRIEF, agentId: 'agent-1' },
    })
  })

  it('handle-chat-message sends agent.profile before run.finished', async () => {
    const profile = { company: ['Vende cursos'], people: [], work: [] }
    const updated = { ...profile, work: ['Cuida do site'] }
    const { handle, events } = setup({
      script: async function* () {
        yield { kind: 'text', text: 'Anotado.' }
        yield { kind: 'profile', profile }
        yield { kind: 'profile', profile: updated }
        yield done({ text: 'Anotado.' })
      },
    })

    await handle.execute(message('r1'))

    expect(events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: 'Anotado.' },
      { type: 'agent.profile', runId: 'r1', agentId: 'agent-1', profile },
      {
        type: 'agent.profile',
        runId: 'r1',
        agentId: 'agent-1',
        profile: updated,
      },
      expect.objectContaining({
        type: 'run.finished',
        seq: 2,
        status: 'completed',
        text: 'Anotado.',
      }),
    ])
  })

  it('a proposta sai como approval.requested antes do run.finished', async () => {
    const proposal = {
      roleId: 'marketing.copywriter',
      squad: { newName: 'Lançamento' },
      reason: 'Falta redator',
    }
    const { handle, events } = setup({
      script: async function* () {
        yield { kind: 'approval', proposal }
        yield done({ text: '' })
      },
    })

    await handle.execute(message('r1'))

    expect(events.map((e) => e.type)).toEqual([
      'run.started',
      'approval.requested',
      'run.finished',
    ])
    expect(events[1]).toEqual({
      type: 'approval.requested',
      runId: 'r1',
      agentId: 'agent-1',
      kind: 'hire',
      request: proposal,
    })
  })

  it('fails with login message when claude not logged in', async () => {
    const { handle, events, inputs } = setup({ loggedIn: false })

    await handle.execute(message('r1'))

    expect(inputs).toHaveLength(0)
    expect(events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      {
        type: 'run.finished',
        runId: 'r1',
        seq: 1,
        status: 'failed',
        text: '',
        error: CLAUDE_LOGIN_REQUIRED,
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
      },
    ])
  })

  it('fails when project path is not on this computer', async () => {
    const { handle, events, inputs } = setup()

    await handle.execute(message('r1', { projectId: 'outro' }))

    expect(inputs).toHaveLength(0)
    expect(events.at(-1)).toMatchObject({
      type: 'run.finished',
      seq: 1,
      status: 'failed',
      error: PROJECT_NOT_HERE,
    })
    expect(PROJECT_NOT_HERE).toBe('Projeto não está neste computador')
  })

  it('reports a brain error as failed with its message', async () => {
    const { handle, events } = setup({
      script: async function* () {
        yield done({ text: '', error: 'Configure a chave' })
      },
    })

    await handle.execute(message('r1'))

    expect(events.at(-1)).toMatchObject({
      status: 'failed',
      error: 'Configure a chave',
      seq: 1,
    })
  })

  it('finishes as failed when the brain throws, and ignores chunks after done', async () => {
    const throwing = setup({
      script: async function* () {
        yield { kind: 'text', text: 'Parcial' }
        throw new Error('quebrou')
      },
    })
    await throwing.handle.execute(message('r1'))
    expect(throwing.events.at(-1)).toEqual({
      type: 'run.finished',
      runId: 'r1',
      seq: 2,
      status: 'failed',
      text: '',
      error: REPLY_FAILED,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
    })

    const extra = setup({
      script: async function* () {
        yield done()
        yield { kind: 'text', text: 'depois do fim' }
      },
    })
    await extra.handle.execute(message('r2'))
    expect(extra.events.map((event) => event.type)).toEqual([
      'run.started',
      'run.finished',
    ])
  })

  it('finishes as failed when the brain ends without done or the login check throws', async () => {
    const noDone = setup({
      script: async function* () {
        yield { kind: 'text', text: 'oi' }
      },
    })
    await noDone.handle.execute(message('r1'))
    expect(noDone.events.at(-1)).toMatchObject({
      status: 'failed',
      error: REPLY_FAILED,
    })

    const authThrows = setup({ loggedIn: () => Promise.reject(new Error('x')) })
    await authThrows.handle.execute(message('r2'))
    expect(authThrows.events.at(-1)).toMatchObject({
      seq: 1,
      status: 'failed',
      error: REPLY_FAILED,
    })
  })

  it('cancel aborts the brain signal and finishes as cancelled', async () => {
    const started = gate()
    const { handle, cancel, events, inputs } = setup({
      script: async function* (input) {
        yield { kind: 'text', text: 'Lendo' }
        started.open()
        await new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve()),
        )
        yield done({ text: 'Lendo', error: 'Resposta cancelada' })
      },
    })

    const running = handle.execute(message('r1'))
    await started.promise
    await cancel.execute({
      id: 'cmd-cancel',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'r1' },
    })
    await running

    expect(inputs[0]?.signal.aborted).toBe(true)
    expect(events.at(-1)).toMatchObject({
      type: 'run.finished',
      seq: 2,
      status: 'cancelled',
      text: 'Lendo',
      error: 'Resposta cancelada',
    })
  })

  it('cancelled run whose brain throws still finishes as cancelled', async () => {
    const started = gate()
    const { handle, cancel, events } = setup({
      script: async function* (input) {
        started.open()
        await new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve()),
        )
        if (input.signal.aborted) throw new Error('abortado')
        yield done()
      },
    })

    const running = handle.execute(message('r1'))
    await started.promise
    await cancel.execute({
      id: 'c',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'r1' },
    })
    await running

    expect(events.at(-1)).toMatchObject({
      status: 'cancelled',
      error: REPLY_FAILED,
    })
  })

  it('cancel of an unknown run does nothing', async () => {
    const { cancel, events } = setup()
    await cancel.execute({
      id: 'c',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'nenhum' },
    })
    expect(events).toEqual([])
  })

  it('fourth concurrent message waits until one finishes', async () => {
    const gates = new Map<string, ReturnType<typeof gate>>()
    const { handle, inputs, of } = setup({
      script: async function* (input) {
        const g = gate()
        gates.set(input.text, g)
        await g.promise
        yield done({ text: input.text })
      },
    })

    const runs = ['r1', 'r2', 'r3', 'r4'].map((runId) =>
      handle.execute(message(runId, { text: runId })),
    )
    await tick()
    await tick()

    expect(inputs.map((input) => input.text)).toEqual(['r1', 'r2', 'r3'])
    expect(of('r4')).toEqual([])

    gates.get('r2')?.open()
    await runs[1]
    await tick()
    await tick()

    expect(inputs.map((input) => input.text)).toEqual(['r1', 'r2', 'r3', 'r4'])
    expect(of('r4')).toEqual([{ type: 'run.started', runId: 'r4', seq: 0 }])

    for (const runId of ['r1', 'r3', 'r4']) gates.get(runId)?.open()
    await Promise.all(runs)
    expect(of('r4').at(-1)).toMatchObject({
      type: 'run.finished',
      status: 'completed',
      seq: 1,
    })
  })

  it('cancel of a queued run removes it from the queue: started then cancelled', async () => {
    const first = gate()
    const { handle, cancel, inputs, of } = setup({
      limit: 1,
      script: async function* () {
        await first.promise
        yield done()
      },
    })

    const running = handle.execute(message('r1'))
    const queued = handle.execute(message('r2'))
    await tick()
    await cancel.execute({
      id: 'c',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'r2' },
    })
    await queued

    expect(of('r2')).toEqual([
      { type: 'run.started', runId: 'r2', seq: 0 },
      {
        type: 'run.finished',
        runId: 'r2',
        seq: 1,
        status: 'cancelled',
        text: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
      },
    ])
    first.open()
    await running
    expect(inputs).toHaveLength(1)
  })
})
