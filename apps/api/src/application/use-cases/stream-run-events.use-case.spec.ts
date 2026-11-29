import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RunEvent } from '@capricorn/agents'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { RunHub } from '../services/run-hub.js'
import {
  type RunEventPayload,
  StreamRunEvents,
} from './stream-run-events.use-case.js'

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let useCase: StreamRunEvents
let sent: RunEventPayload[]
let ended: number
const sink = {
  send: (event: RunEventPayload) => sent.push(event),
  end: () => {
    ended += 1
  },
}

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  useCase = new StreamRunEvents({ ...repos, hub })
  sent = []
  ended = 0
  await seedAgentWorld(repos)
  const chat = await repos.chats.findOrCreate({
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    userId: 'user-ana',
  })
  await repos.runs.create({
    id: 'run-1',
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: chat.id,
  })
  await repos.runs.update('run-1', { status: 'running' })
})

const input = (
  overrides: Partial<Parameters<StreamRunEvents['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  agentId: 'agent-1',
  runId: 'run-1',
  after: -1,
  ...overrides,
})

const delta = (seq: number, text = `parte ${seq}`): RunEventPayload => ({
  type: 'run.delta',
  runId: 'run-1',
  seq,
  text,
})

const finished = (seq: number, text = 'Pronto.'): RunEventPayload => ({
  type: 'run.finished',
  runId: 'run-1',
  seq,
  status: 'completed',
  text,
  costUsd: 0.1,
  inputTokens: 10,
  outputTokens: 5,
})

const store = (
  payload: RunEventPayload,
  id = `ev-${payload.seq}-${payload.type}`,
) =>
  repos.runEvents.insertIgnoringDuplicate({
    id,
    runId: 'run-1',
    seq: payload.seq,
    type: payload.type,
    payload,
  })

const publish = (payload: RunEventPayload) =>
  hub.publish('run-1', {
    id: `live-${payload.seq}`,
    type: payload.type,
    payload,
  } as RunEvent)

const listenerCount = () =>
  (hub as unknown as { listeners: Map<string, Set<unknown>> }).listeners.get(
    'run-1',
  )?.size ?? 0

describe('StreamRunEvents', () => {
  it('replays stored events after seq then live, ends on finished', async () => {
    await store({ type: 'run.started', runId: 'run-1', seq: 0 })
    await store(delta(1))
    await store(delta(2))

    await useCase.execute(input({ after: 0 }), sink)

    expect(sent).toEqual([delta(1), delta(2)])
    expect(listenerCount()).toBe(1)

    publish(delta(2)) // já enviado no replay
    publish(delta(3))
    publish(finished(4))
    publish(delta(5)) // depois do fim: nada

    expect(sent).toEqual([delta(1), delta(2), delta(3), finished(4)])
    expect(ended).toBe(1)
    expect(listenerCount()).toBe(0)
  })

  it('a live run.started with a new id restarts the seq tracking (runner restarted)', async () => {
    const started: RunEventPayload = {
      type: 'run.started',
      runId: 'run-1',
      seq: 0,
    }
    await store(started)
    await store(delta(1))
    await store(delta(2))

    await useCase.execute(input(), sink)
    publish(started) // id novo (live-0): recomeço
    publish(delta(1, 'de novo'))
    publish(started) // o mesmo recomeço repetido: nada
    publish(delta(1, 'de novo'))
    publish(finished(2))

    expect(sent).toEqual([
      started,
      delta(1),
      delta(2),
      started,
      delta(1, 'de novo'),
      finished(2),
    ])
    expect(ended).toBe(1)
  })

  it('a restart reaches a client that reconnected after the first run.started', async () => {
    const started: RunEventPayload = {
      type: 'run.started',
      runId: 'run-1',
      seq: 0,
    }
    await store(started)
    await store(delta(1))
    await store(delta(2))

    await useCase.execute(input({ after: 2 }), sink)
    publish(started)
    publish(delta(1, 'de novo'))

    expect(sent).toEqual([started, delta(1, 'de novo')])
  })

  it('the stored run.started arriving again live does not restart', async () => {
    const started: RunEventPayload = {
      type: 'run.started',
      runId: 'run-1',
      seq: 0,
    }
    await store(started, 'live-0')
    await store(delta(1))

    await useCase.execute(input(), sink)
    publish(started)
    publish(delta(1))

    expect(sent).toEqual([started, delta(1)])
  })

  it('live events that arrive while replaying are held and sent once, in order', async () => {
    await store(delta(0))
    const listAfter = repos.runEvents.listAfter.bind(repos.runEvents)
    vi.spyOn(repos.runEvents, 'listAfter').mockImplementationOnce(
      async (runId, seq) => {
        const stored = await listAfter(runId, seq)
        // chegam ao vivo enquanto o replay lê o banco: o 0 é repetido
        publish(delta(0))
        publish(delta(1))
        return stored
      },
    )

    await useCase.execute(input(), sink)

    expect(sent).toEqual([delta(0), delta(1)])
    publish(delta(2))
    expect(sent).toEqual([delta(0), delta(1), delta(2)])
    expect(ended).toBe(0)
  })

  it('a finish held during the replay ends the stream', async () => {
    vi.spyOn(repos.runEvents, 'listAfter').mockImplementationOnce(async () => {
      publish(finished(0))
      return []
    })

    await useCase.execute(input(), sink)

    expect(sent).toEqual([finished(0)])
    expect(ended).toBe(1)
    expect(listenerCount()).toBe(0)
  })

  it('replay stops at the first run.finished (a losing duplicate may be stored)', async () => {
    await store(delta(0))
    await store(finished(1))
    await store(finished(2, 'perdedor'), 'ev-loser')
    await repos.runs.update('run-1', { status: 'completed' })

    await useCase.execute(input(), sink)

    expect(sent).toEqual([delta(0), finished(1)])
    expect(ended).toBe(1)
    expect(listenerCount()).toBe(0)
  })

  it('run already finished, nothing after `after`: ends right away', async () => {
    await store(finished(3))
    await repos.runs.update('run-1', { status: 'completed' })

    await useCase.execute(input({ after: 3 }), sink)

    expect(sent).toEqual([])
    expect(ended).toBe(1)
    expect(listenerCount()).toBe(0)
  })

  it('run finished between the replay and the status check: reads the finish again', async () => {
    const listAfter = repos.runEvents.listAfter.bind(repos.runEvents)
    vi.spyOn(repos.runEvents, 'listAfter').mockImplementationOnce(
      async (runId, seq) => {
        const stored = await listAfter(runId, seq)
        await store(finished(0))
        await repos.runs.update('run-1', { status: 'failed' })
        return stored
      },
    )

    await useCase.execute(input(), sink)

    expect(sent).toEqual([finished(0)])
    expect(ended).toBe(1)
  })

  it('run removed meanwhile: ends', async () => {
    const findById = repos.runs.findById.bind(repos.runs)
    vi.spyOn(repos.runs, 'findById')
      .mockImplementationOnce(findById)
      .mockResolvedValueOnce(null)

    await useCase.execute(input(), sink)

    expect(ended).toBe(1)
    expect(listenerCount()).toBe(0)
  })

  it('stop (client gone) unsubscribes and sends nothing else', async () => {
    const stop = await useCase.execute(input(), sink)

    stop()
    stop()
    publish(delta(0))

    expect(sent).toEqual([])
    expect(ended).toBe(0)
    expect(listenerCount()).toBe(0)
  })

  it('a failure while replaying unsubscribes and rethrows', async () => {
    vi.spyOn(repos.runEvents, 'listAfter').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute(input(), sink)).rejects.toThrow('banco caiu')
    expect(listenerCount()).toBe(0)
  })

  it.each([
    ['unknown run', { runId: 'nada' }],
    ['run of another person', { userId: 'user-bia' }],
    ['member outside project', { ability: abilityOf('member', []) }],
  ])('%s gets 404 without subscribing', async (_name, overrides) => {
    await expect(useCase.execute(input(overrides), sink)).rejects.toMatchObject(
      { code: 'not_found' },
    )
    expect(listenerCount()).toBe(0)
  })

  it('a task run of the agent (no chat) gets 404 without subscribing', async () => {
    await repos.runs.create({
      id: 'run-task',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: null,
      taskId: 't1',
      taskRole: 'work',
    })

    await expect(
      useCase.execute(input({ runId: 'run-task' }), sink),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect(
      (
        hub as unknown as { listeners: Map<string, Set<unknown>> }
      ).listeners.get('run-task')?.size ?? 0,
    ).toBe(0)
  })
})
