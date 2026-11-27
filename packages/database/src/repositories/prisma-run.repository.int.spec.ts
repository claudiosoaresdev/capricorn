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
      sessionId: null,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      finishedAt: null,
    })
    expect(await runs.findById('run-1')).toStrictEqual(created)
    expect(await runs.findById('nada')).toBeNull()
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
})
