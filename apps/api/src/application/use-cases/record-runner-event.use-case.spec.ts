import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RunnerEvent } from '@capricorn/agents'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { RunHub } from '../services/run-hub.js'
import {
  type RecordableRunnerEvent,
  RecordRunnerEvent,
} from './record-runner-event.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let published: RunnerEvent[]
let useCase: RecordRunnerEvent

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  const hub = new RunHub()
  published = []
  hub.subscribe('run-1', (event) => published.push(event))
  useCase = new RecordRunnerEvent({
    ...repos,
    hub,
    clock: { now: () => NOW },
  })
  await repos.projectRunners.upsertMany('runner-1', [
    { projectId: 'p1', path: '/code/p1' },
  ])
  await repos.runs.create({
    id: 'run-1',
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: 'chat-1',
  })
  await repos.chatMessages.create({
    id: 'msg-person',
    chatId: 'chat-1',
    role: 'person',
    text: 'oi',
    status: 'queued',
    runId: 'run-1',
  })
})

const started = (id = 'ev-start', runId = 'run-1'): RecordableRunnerEvent => ({
  id,
  type: 'run.started',
  payload: { type: 'run.started', runId, seq: 0 },
})

const delta = (id: string, seq: number): RecordableRunnerEvent => ({
  id,
  type: 'run.delta',
  payload: { type: 'run.delta', runId: 'run-1', seq, text: 'pen' },
})

type Finished = Extract<RecordableRunnerEvent, { type: 'run.finished' }>

const finished = (
  id = 'ev-end',
  overrides: Partial<Finished['payload']> = {},
): RecordableRunnerEvent => ({
  id,
  type: 'run.finished',
  payload: {
    type: 'run.finished',
    runId: 'run-1',
    seq: 5,
    status: 'completed',
    text: 'Pronto: o site usa Next.',
    sessionId: 'claude-1',
    costUsd: 0.25,
    inputTokens: 100,
    outputTokens: 40,
    ...overrides,
  },
})

const agentMessages = () =>
  repos.data.messages.filter((m) => m.role === 'agent')
const personMessage = () =>
  repos.data.messages.find((m) => m.id === 'msg-person')

describe('RecordRunnerEvent', () => {
  it('run.started põe a execução em andamento e a mensagem da pessoa como entregue', async () => {
    expect(await useCase.execute('runner-1', started())).toBe('applied')

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect(personMessage()?.status).toBe('delivered')
    expect(published).toEqual([started()])
    expect(repos.data.runEvents.get('ev-start')).toMatchObject({
      runId: 'run-1',
      seq: 0,
      type: 'run.started',
      payload: started().payload,
    })
  })

  it('run.delta é gravado e publicado sem mudar a execução', async () => {
    await useCase.execute('runner-1', started())

    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe('applied')

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect(published).toHaveLength(2)
  })

  it('run.started com id novo numa execução em andamento recomeça os eventos (runner reiniciou)', async () => {
    await useCase.execute('runner-1', started())
    await useCase.execute('runner-1', delta('ev-1', 1))
    await useCase.execute('runner-1', delta('ev-2', 2))

    expect(await useCase.execute('runner-1', started('ev-start-2'))).toBe(
      'applied',
    )

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect([...repos.data.runEvents.keys()]).toEqual(['ev-start-2'])
    expect(published.at(-1)).toEqual(started('ev-start-2'))
    // depois do recomeço os seqs voltam a contar do zero sem colidir
    expect(await useCase.execute('runner-1', delta('ev-1b', 1))).toBe('applied')
    expect(
      (await repos.runEvents.listAfter('run-1', -1)).map((e) => e.id),
    ).toEqual(['ev-start-2', 'ev-1b'])
  })

  it('run.started repetido com o mesmo id não recomeça os eventos', async () => {
    await useCase.execute('runner-1', started())
    await useCase.execute('runner-1', delta('ev-1', 1))

    expect(await useCase.execute('runner-1', started())).toBe('duplicate')

    expect(repos.data.runEvents.size).toBe(2)
  })

  it('duplicate event id is acked but not applied twice', async () => {
    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe('applied')
    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe(
      'duplicate',
    )

    expect(published).toHaveLength(1)
    expect(repos.data.runEvents.size).toBe(1)
  })

  it('run.finished creates exactly one agent message', async () => {
    await useCase.execute('runner-1', started())

    const outcomes = await Promise.all([
      useCase.execute('runner-1', finished('ev-end')),
      useCase.execute('runner-1', finished('ev-end')),
      // o mesmo fim reenviado com outro id (runner reiniciou e rodou de novo)
      useCase.execute('runner-1', finished('ev-end-2')),
    ])

    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(1)
    // o fim que perdeu não fica gravado nem é publicado
    expect(repos.data.runEvents.has('ev-end-2')).toBe(false)
    expect(published.filter((e) => e.type === 'run.finished')).toHaveLength(1)
    expect(agentMessages()).toEqual([
      expect.objectContaining({
        chatId: 'chat-1',
        role: 'agent',
        text: 'Pronto: o site usa Next.',
        status: 'done',
        runId: 'run-1',
      }),
    ])
    expect(personMessage()?.status).toBe('done')
    expect(await repos.runs.findById('run-1')).toMatchObject({
      status: 'completed',
      error: null,
      sessionId: 'claude-1',
      costUsd: 0.25,
      inputTokens: 100,
      outputTokens: 40,
      finishedAt: NOW,
    })
  })

  it.each([
    [
      'ao criar a mensagem do agente',
      () =>
        vi
          .spyOn(repos.chatMessages, 'create')
          .mockRejectedValueOnce(new Error('banco caiu')),
    ],
    [
      'ao terminar a execução',
      () =>
        vi
          .spyOn(repos.runs, 'transition')
          .mockRejectedValueOnce(new Error('banco caiu')),
    ],
  ])(
    'falha %s desfaz tudo e o reenvio do runner termina a execução',
    async (_case, breakWrite) => {
      await useCase.execute('runner-1', started())
      breakWrite()

      await expect(useCase.execute('runner-1', finished())).rejects.toThrow(
        'banco caiu',
      )
      expect(repos.data.runEvents.has('ev-end')).toBe(false)
      expect((await repos.runs.findById('run-1'))?.status).toBe('running')
      expect(agentMessages()).toHaveLength(0)

      expect(await useCase.execute('runner-1', finished())).toBe('applied')
      expect(agentMessages()).toHaveLength(1)
      expect(personMessage()?.status).toBe('done')
      expect((await repos.runs.findById('run-1'))?.status).toBe('completed')
    },
  )

  it('run.finished com falha: mensagem do agente com o erro, as duas failed', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', {
        status: 'failed',
        text: '',
        error: 'Faça login no Claude Code pelo terminal',
        sessionId: undefined,
      }),
    )

    expect(agentMessages()).toEqual([
      expect.objectContaining({
        text: 'Faça login no Claude Code pelo terminal',
        status: 'failed',
      }),
    ])
    expect(personMessage()?.status).toBe('failed')
    expect(await repos.runs.findById('run-1')).toMatchObject({
      status: 'failed',
      error: 'Faça login no Claude Code pelo terminal',
      sessionId: null,
    })
  })

  it('run.finished cancelado sem texto avisa o cancelamento', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', { status: 'cancelled', text: '' }),
    )

    expect(agentMessages()[0]).toMatchObject({
      text: 'Execução cancelada.',
      status: 'failed',
    })
    expect((await repos.runs.findById('run-1'))?.status).toBe('cancelled')
  })

  it('run.finished falho sem texto nem erro fica com texto vazio', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', { status: 'failed', text: '' }),
    )

    expect(agentMessages()[0]).toMatchObject({ text: '', status: 'failed' })
  })

  it('eventos de execução já terminada são ignorados (sem segunda mensagem)', async () => {
    await useCase.execute('runner-1', finished())

    expect(await useCase.execute('runner-1', started('ev-novo'))).toBe(
      'ignored',
    )
    expect(
      await useCase.execute('runner-1', finished('ev-novo-fim', { seq: 9 })),
    ).toBe('ignored')

    expect(agentMessages()).toHaveLength(1)
    expect((await repos.runs.findById('run-1'))?.status).toBe('completed')
    expect(repos.data.runEvents.has('ev-novo')).toBe(false)
    expect(published).toHaveLength(1)
  })

  it('execução de projeto atendido por outro runner é ignorada', async () => {
    expect(await useCase.execute('runner-2', started())).toBe('ignored')

    expect((await repos.runs.findById('run-1'))?.status).toBe('queued')
    expect(repos.data.runEvents.size).toBe(0)
    expect(published).toHaveLength(0)
  })

  it('execução desconhecida é ignorada', async () => {
    expect(
      await useCase.execute('runner-1', started('ev-x', 'run-sumiu')),
    ).toBe('ignored')
    expect(repos.data.runEvents.size).toBe(0)
  })

  it('agent.profile ainda não é gravado: ignorado (o gateway confirma)', async () => {
    const profile: RecordableRunnerEvent = {
      id: 'ev-profile',
      type: 'agent.profile',
      payload: {
        type: 'agent.profile',
        runId: 'run-1',
        agentId: 'agent-1',
        profile: { company: ['Vende café'], people: [], work: [] },
      },
    }

    expect(await useCase.execute('runner-1', profile)).toBe('ignored')
    expect(repos.data.runEvents.size).toBe(0)
    expect(published).toHaveLength(0)
  })

  it('ack do runner confirma só os comandos dele', async () => {
    const enqueue = (id: string, runnerId: string) =>
      repos.cloudCommands.enqueue({
        id,
        runnerId,
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'run-1' },
      })
    await enqueue('c1', 'runner-1')
    await enqueue('c2', 'runner-2')
    const ack = (id: string): RecordableRunnerEvent => ({
      id: `ack-${id}`,
      type: 'ack',
      payload: { type: 'ack', id },
    })

    expect(await useCase.execute('runner-1', ack('c1'))).toBe('applied')
    await useCase.execute('runner-1', ack('c2'))

    expect(await repos.cloudCommands.listPending('runner-1')).toEqual([])
    expect(await repos.cloudCommands.listPending('runner-2')).toHaveLength(1)
    expect(repos.data.commands.get('c1')?.ackedAt).toEqual(NOW)
  })
})
