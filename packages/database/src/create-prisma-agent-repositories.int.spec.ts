import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { createPrismaAgentRepositories } from './create-prisma-agent-repositories.ts'
import { seedAgentWorld } from './testing/fixtures.ts'
import { createTestPrisma, truncateAll } from './testing/test-database.ts'

const prisma = createTestPrisma()
afterAll(() => prisma.$disconnect())

describe('createPrismaAgentRepositories', () => {
  it('exposes every agent repository', () => {
    expect(Object.keys(createPrismaAgentRepositories(prisma)).sort()).toEqual([
      'chatMessages',
      'chats',
      'cloudCommands',
      'projectRunners',
      'projects',
      'runEvents',
      'runners',
      'runs',
      'transaction',
    ])
  })
})

describe('transaction', () => {
  const repos = createPrismaAgentRepositories(prisma)
  let world: Awaited<ReturnType<typeof seedAgentWorld>>
  let chatId: string

  beforeEach(async () => {
    await truncateAll(prisma)
    world = await seedAgentWorld(prisma)
    const { companyId, projectId, agentId, userId } = world
    chatId = (
      await repos.chats.findOrCreate({ companyId, projectId, agentId, userId })
    ).id
    await repos.runs.create({
      id: 'run-1',
      companyId,
      projectId,
      agentId,
      chatId,
    })
  })

  const writeAll = (
    tx: Parameters<Parameters<typeof repos.transaction>[0]>[0],
  ) =>
    Promise.all([
      tx.runEvents.insertIgnoringDuplicate({
        id: 'ev-1',
        runId: 'run-1',
        seq: 0,
        type: 'run.finished',
        payload: {},
      }),
      tx.runs.transition('run-1', ['queued'], { status: 'completed' }),
    ]).then(() =>
      tx.chatMessages.create({
        chatId,
        role: 'agent',
        text: 'feito',
        status: 'done',
        runId: 'run-1',
      }),
    )

  it('commits every write together and returns the result', async () => {
    const message = await repos.transaction(writeAll)

    expect(message.text).toBe('feito')
    expect((await repos.runs.findById('run-1'))?.status).toBe('completed')
    expect(await prisma.runEvent.count()).toBe(1)
  })

  it('rolls back every write when one fails', async () => {
    const attempt = repos.transaction(async (tx) => {
      await writeAll(tx)
      throw new Error('falhou no meio')
    })

    await expect(attempt).rejects.toThrow('falhou no meio')
    expect((await repos.runs.findById('run-1'))?.status).toBe('queued')
    expect(await prisma.runEvent.count()).toBe(0)
    expect(await prisma.chatMessage.count()).toBe(0)
  })
})
