import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaRunRepositories } from './prisma-run.repository.ts'

const prisma = createTestPrisma()
const { runs, runEvents } = createPrismaRunRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>
let chatId: string

function aRun(overrides = {}) {
  return {
    id: 'run-1',
    companyId: world.companyId,
    projectId: world.projectId,
    agentId: world.agentId,
    chatId,
    ...overrides,
  }
}

function anEvent(overrides = {}) {
  return {
    id: 'ev-1',
    runId: 'run-1',
    seq: 1,
    type: 'run.text',
    payload: { text: 'oi' },
    createdAt: NOW,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  chatId = (
    await prisma.chat.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        userId: world.userId,
      },
    })
  ).id
})
afterAll(() => prisma.$disconnect())

describe('runs', () => {
  it('create starts queued with zeroed usage and findById reads it back', async () => {
    const created = await runs.create(aRun())

    expect(created).toMatchObject({
      id: 'run-1',
      status: 'queued',
      error: null,
      squadId: null,
      taskId: null,
      threadId: null,
      taskRole: null,
      resultText: null,
      sessionId: null,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      finishedAt: null,
    })
    expect(await runs.findById('run-1')).toStrictEqual(created)
    expect(await runs.findById('nada')).toBeNull()
  })

  it('create keeps the squad the agent had; deleting the squad clears it', async () => {
    await prisma.team.create({
      data: { id: 'team-1', companyId: world.companyId, sector: 'engineering' },
    })
    await prisma.squad.create({
      data: {
        id: 'squad-1',
        companyId: world.companyId,
        teamId: 'team-1',
        name: 'Alfa',
      },
    })

    const created = await runs.create(aRun({ squadId: 'squad-1' }))
    expect(created.squadId).toBe('squad-1')
    expect((await runs.findById('run-1'))?.squadId).toBe('squad-1')

    await prisma.squad.delete({ where: { id: 'squad-1' } })
    expect((await runs.findById('run-1'))?.squadId).toBeNull()
  })

  it('update applies only the given fields', async () => {
    await runs.create(aRun())

    const running = await runs.update('run-1', {
      status: 'running',
      sessionId: 'claude-session',
    })
    expect(running).toMatchObject({
      status: 'running',
      sessionId: 'claude-session',
      costUsd: 0,
    })

    const done = await runs.update('run-1', {
      status: 'completed',
      costUsd: 0.0123,
      inputTokens: 10,
      outputTokens: 20,
      finishedAt: NOW,
    })
    expect(done).toMatchObject({
      status: 'completed',
      sessionId: 'claude-session',
      costUsd: 0.0123,
      inputTokens: 10,
      outputTokens: 20,
      finishedAt: NOW,
    })

    const failed = await runs.update('run-1', {
      status: 'failed',
      error: 'Faça login no Claude Code pelo terminal',
    })
    expect(failed.error).toBe('Faça login no Claude Code pelo terminal')
  })
})

describe('runs of tasks', () => {
  async function aTask() {
    await runs.create(aRun({ id: 'run-p1' }))
    const plan = await prisma.plan.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        chatId,
        proposedByRunId: 'run-p1',
        slug: 'p',
        title: 'P',
        summary: '',
        estimateUsd: 0,
        estimateMinutes: 1,
        createdByUserId: world.userId,
        tasks: {
          create: [{ n: 1, kind: 'WORK', title: 'T', acceptance: 'A' }],
        },
      },
      include: { tasks: true },
    })
    const thread = await prisma.feedThread.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        taskId: plan.tasks[0]!.id,
      },
    })
    return { taskId: plan.tasks[0]!.id, threadId: thread.id }
  }

  it('run without chat stores taskId and role', async () => {
    const { taskId, threadId } = await aTask()

    const created = await runs.create(
      aRun({ chatId: null, taskId, threadId, taskRole: 'review' }),
    )

    expect(created).toMatchObject({
      chatId: null,
      taskId,
      threadId,
      taskRole: 'review',
      resultText: null,
    })
    expect(await runs.findById('run-1')).toStrictEqual(created)

    const done = await runs.update('run-1', {
      status: 'completed',
      resultText: 'Pronto.',
    })
    expect(done.resultText).toBe('Pronto.')
  })

  it('listActiveByAgent lists the queued and running runs of the agent, oldest first', async () => {
    await runs.create(aRun({ id: 'run-a' }))
    await runs.create(aRun({ id: 'run-b' }))
    await runs.create(aRun({ id: 'run-c' }))
    await runs.update('run-b', { status: 'running' })
    await runs.update('run-c', { status: 'completed' })
    await prisma.run.update({
      where: { id: 'run-a' },
      data: { createdAt: minutesFrom(NOW, 1) },
    })
    await prisma.run.update({
      where: { id: 'run-b' },
      data: { createdAt: NOW },
    })

    const active = await runs.listActiveByAgent(world.agentId)

    expect(active.map((r) => r.id)).toEqual(['run-b', 'run-a'])
    expect(await runs.listActiveByAgent('outro')).toEqual([])
  })
})

describe('runs.transition', () => {
  it('applies the patch only from the given statuses', async () => {
    await runs.create(aRun())

    expect(
      await runs.transition('run-1', ['queued'], { status: 'running' }),
    ).toBe(true)
    expect(
      await runs.transition('run-1', ['queued'], { status: 'running' }),
    ).toBe(false)
    expect(
      await runs.transition('run-1', ['queued', 'running'], {
        status: 'completed',
        sessionId: 's-1',
        costUsd: 0.5,
        inputTokens: 3,
        outputTokens: 4,
        finishedAt: NOW,
      }),
    ).toBe(true)
    expect(await runs.findById('run-1')).toMatchObject({
      status: 'completed',
      sessionId: 's-1',
      costUsd: 0.5,
      finishedAt: NOW,
    })
    expect(
      await runs.transition('run-1', ['queued', 'running'], {
        status: 'failed',
      }),
    ).toBe(false)
    expect(await runs.transition('nada', ['queued'], {})).toBe(false)
  })

  it('is atomic: concurrent finishes, only one wins', async () => {
    await runs.create(aRun())
    const finish = () =>
      runs.transition('run-1', ['queued', 'running'], { status: 'completed' })

    const results = await Promise.all([finish(), finish(), finish()])

    expect(results.filter(Boolean)).toHaveLength(1)
  })
})

describe('runEvents', () => {
  beforeEach(async () => {
    await runs.create(aRun())
  })

  it('insertIgnoringDuplicate returns false on repeated id', async () => {
    expect(await runEvents.insertIgnoringDuplicate(anEvent())).toBe(true)
    expect(
      await runEvents.insertIgnoringDuplicate(anEvent({ payload: { x: 1 } })),
    ).toBe(false)

    const results = await Promise.all([
      runEvents.insertIgnoringDuplicate(anEvent({ id: 'ev-2', seq: 2 })),
      runEvents.insertIgnoringDuplicate(anEvent({ id: 'ev-2', seq: 2 })),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await prisma.runEvent.count()).toBe(2)
  })

  it('listAfter returns the events after a seq, in order', async () => {
    for (const seq of [3, 1, 2]) {
      await runEvents.insertIgnoringDuplicate(
        anEvent({ id: `ev-${seq}`, seq, createdAt: minutesFrom(NOW, seq) }),
      )
    }

    const events = await runEvents.listAfter('run-1', 1)

    expect(events.map((e) => e.seq)).toStrictEqual([2, 3])
    expect(events[0]).toStrictEqual(
      anEvent({ id: 'ev-2', seq: 2, createdAt: minutesFrom(NOW, 2) }),
    )
    expect(await runEvents.listAfter('run-1', 0)).toHaveLength(3)
  })

  it('deleteByRun removes the run events (seq >= 0) except the kept id', async () => {
    await runs.create(aRun({ id: 'run-2' }))
    for (const seq of [0, 1, 2]) {
      await runEvents.insertIgnoringDuplicate(anEvent({ id: `ev-${seq}`, seq }))
    }
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'ev-new', seq: 0, type: 'run.started' }),
    )
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'other', runId: 'run-2', seq: 1 }),
    )
    // linha de deduplicação do agent.profile (seq -1): fica
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'ev-profile', seq: -1, type: 'agent.profile' }),
    )

    expect(await runEvents.deleteByRun('run-1', 'ev-new')).toBe(3)

    expect((await runEvents.listAfter('run-1', -2)).map((e) => e.id)).toEqual([
      'ev-profile',
      'ev-new',
    ])
    expect(await runEvents.listAfter('run-2', 0)).toHaveLength(1)
  })
})

describe('runEvents.latestActivity', () => {
  beforeEach(async () => {
    for (const id of ['run-1', 'run-2', 'run-3'])
      await runs.create(aRun({ id }))
  })

  const tool = (id: string, runId: string, seq: number, summary: string) =>
    anEvent({
      id,
      runId,
      seq,
      type: 'run.tool',
      payload: { type: 'run.tool', runId, seq, name: 'Bash', summary },
      createdAt: minutesFrom(NOW, seq),
    })

  it('per run: the last tool summary (text after it does not count), or the start', async () => {
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 's1', seq: 0, type: 'run.started' }),
    )
    await runEvents.insertIgnoringDuplicate(
      tool('t1', 'run-1', 1, 'Lendo app/page.tsx'),
    )
    await runEvents.insertIgnoringDuplicate(
      tool('t2', 'run-1', 2, 'Rodando npm run build'),
    )
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'd3', seq: 3, type: 'run.delta', payload: { text: 'ok' } }),
    )
    // fora do stream (seq -1): não é atividade
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'p', seq: -1, type: 'run.tool', payload: {} }),
    )
    await runEvents.insertIgnoringDuplicate(
      anEvent({
        id: 's2',
        runId: 'run-2',
        seq: 0,
        type: 'run.started',
        createdAt: minutesFrom(NOW, 5),
      }),
    )
    await runEvents.insertIgnoringDuplicate(
      anEvent({ id: 'd2', runId: 'run-2', seq: 1, type: 'run.delta' }),
    )

    // mesmo seq (não deveria acontecer): desempata pela data e pelo id
    await runEvents.insertIgnoringDuplicate(
      anEvent({
        id: 's3a',
        runId: 'run-3',
        seq: 0,
        type: 'run.started',
        createdAt: minutesFrom(NOW, 7),
      }),
    )
    await runEvents.insertIgnoringDuplicate(
      anEvent({
        id: 's3b',
        runId: 'run-3',
        seq: 0,
        type: 'run.started',
        createdAt: minutesFrom(NOW, 8),
      }),
    )

    const activity = await runEvents.latestActivity(['run-1', 'run-2', 'run-3'])

    expect(activity).toStrictEqual(
      new Map([
        [
          'run-1',
          { summary: 'Rodando npm run build', at: minutesFrom(NOW, 2) },
        ],
        ['run-2', { summary: null, at: minutesFrom(NOW, 5) }],
        ['run-3', { summary: null, at: minutesFrom(NOW, 8) }],
      ]),
    )
    expect(await runEvents.latestActivity([])).toStrictEqual(new Map())
  })
})
