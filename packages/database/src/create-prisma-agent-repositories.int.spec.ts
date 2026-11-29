import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { createPrismaAgentRepositories } from './create-prisma-agent-repositories.ts'
import { seedAgentWorld } from './testing/fixtures.ts'
import { createTestPrisma, truncateAll } from './testing/test-database.ts'

const prisma = createTestPrisma()
afterAll(() => prisma.$disconnect())

describe('createPrismaAgentRepositories', () => {
  it('exposes every agent repository', () => {
    expect(Object.keys(createPrismaAgentRepositories(prisma)).sort()).toEqual([
      'agentRoles',
      'agents',
      'approvals',
      'auditEvents',
      'chatMessages',
      'chats',
      'cloudCommands',
      'feed',
      'permissionExceptions',
      'plans',
      'projectRunners',
      'projects',
      'runEvents',
      'runners',
      'runs',
      'spending',
      'teams',
      'transaction',
    ])
  })
})

const PROFILE = { company: ['Vende café'], people: [], work: [] }
const PROFILE_AT = new Date('2026-11-27T12:00:00.000Z')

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
      tx.agents.updateMemoryProfile(world.agentId, PROFILE, PROFILE_AT),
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
    expect(await repos.agents.findDetail(world.agentId)).toMatchObject({
      memoryProfile: PROFILE,
      memoryProfileUpdatedAt: PROFILE_AT,
    })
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
    expect(await repos.agents.findDetail(world.agentId)).toMatchObject({
      memoryProfile: null,
      memoryProfileUpdatedAt: null,
    })
  })

  it('creates permission exceptions inside the transaction (rolled back with the rest)', async () => {
    const create = (
      tx: Parameters<Parameters<typeof repos.transaction>[0]>[0],
    ) =>
      tx.permissionExceptions.create({
        agentId: world.agentId,
        projectId: world.projectId,
        action: 'PUSH',
        grantedById: world.userId,
        grantedAtRank: 'OPERATOR',
      })

    await expect(
      repos.transaction(async (tx) => {
        await create(tx)
        throw new Error('falhou no meio')
      }),
    ).rejects.toThrow('falhou no meio')
    expect(
      await repos.permissionExceptions.listActive(
        world.agentId,
        world.projectId,
      ),
    ).toEqual([])

    await repos.transaction(create)
    expect(
      await repos.permissionExceptions.listActive(
        world.agentId,
        world.projectId,
      ),
    ).toHaveLength(1)
  })

  it('creates approvals inside the transaction (rolled back with the rest)', async () => {
    const create = (
      tx: Parameters<Parameters<typeof repos.transaction>[0]>[0],
    ) =>
      tx.approvals.create({
        id: 'ap-1',
        companyId: world.companyId,
        projectId: world.projectId,
        type: 'hire',
        requestedByAgentId: world.agentId,
        payload: {},
        expiresAt: PROFILE_AT,
      })

    await expect(
      repos.transaction(async (tx) => {
        await create(tx)
        throw new Error('falhou no meio')
      }),
    ).rejects.toThrow('falhou no meio')
    expect(await repos.approvals.findById('ap-1')).toBeNull()

    await repos.transaction(create)
    expect((await repos.approvals.findById('ap-1'))?.status).toBe('pending')
  })

  it('enqueues cloud commands inside the transaction (rolled back with the rest)', async () => {
    await prisma.runner.create({
      data: {
        id: 'runner-1',
        companyId: world.companyId,
        userId: world.userId,
        sessionId: world.sessionId,
        name: 'Mac',
        lastSeenAt: new Date(),
      },
    })
    const enqueue = (
      tx: Parameters<Parameters<typeof repos.transaction>[0]>[0],
      id: string,
    ) =>
      tx.cloudCommands.enqueue({
        id,
        runnerId: 'runner-1',
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'run-1' },
      })

    const failed = repos.transaction(async (tx) => {
      await enqueue(tx, 'cmd-1')
      throw new Error('falhou no meio')
    })
    await expect(failed).rejects.toThrow('falhou no meio')
    expect(await repos.cloudCommands.listPending('runner-1')).toEqual([])

    await repos.transaction((tx) => enqueue(tx, 'cmd-2'))
    expect(
      (await repos.cloudCommands.listPending('runner-1')).map((c) => c.id),
    ).toEqual(['cmd-2'])
  })
})
