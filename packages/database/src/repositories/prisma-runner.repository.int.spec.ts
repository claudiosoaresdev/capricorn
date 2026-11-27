import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaRunnerRepositories } from './prisma-runner.repository.ts'

const prisma = createTestPrisma()
const { runners, projectRunners, cloudCommands } =
  createPrismaRunnerRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>

function aRunner(overrides = {}) {
  return {
    id: 'runner-1',
    companyId: world.companyId,
    userId: world.userId,
    sessionId: world.sessionId,
    name: 'MacBook da Ana',
    lastSeenAt: NOW,
    connectedAt: NOW,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
})
afterAll(() => prisma.$disconnect())

describe('runners', () => {
  it('upsert creates, then updates the runner of the same session', async () => {
    expect(await runners.upsert(aRunner())).toStrictEqual(aRunner())

    const again = await runners.upsert(
      aRunner({ id: 'outro-id', name: 'Renomeado', connectedAt: null }),
    )

    expect(again).toStrictEqual(
      aRunner({ name: 'Renomeado', connectedAt: null }),
    )
  })

  it('markSeen updates lastSeenAt and connectedAt', async () => {
    await runners.upsert(aRunner({ connectedAt: null }))

    await runners.markSeen('runner-1', minutesFrom(NOW, 5), NOW)

    const row = await prisma.runner.findUnique({ where: { id: 'runner-1' } })
    expect(row?.lastSeenAt).toEqual(minutesFrom(NOW, 5))
    expect(row?.connectedAt).toEqual(NOW)
  })

  it('markSeen keeps connectedAt when it is not given', async () => {
    await runners.upsert(aRunner())

    await runners.markSeen('runner-1', minutesFrom(NOW, 5))

    const row = await prisma.runner.findUnique({ where: { id: 'runner-1' } })
    expect(row?.connectedAt).toEqual(NOW)
  })
})

describe('projectRunners', () => {
  it('upsertMany moves a project to the new runner', async () => {
    await runners.upsert(aRunner())
    await prisma.session.create({
      data: {
        id: 'session-2',
        userId: world.userId,
        deviceName: 'Outro',
        deviceKind: 'DESKTOP',
        lastUsedAt: NOW,
        absoluteExpiresAt: minutesFrom(NOW, 60),
      },
    })
    await runners.upsert(aRunner({ id: 'runner-2', sessionId: 'session-2' }))

    await projectRunners.upsertMany('runner-1', [
      { projectId: world.projectId, path: '/a' },
    ])
    expect(await projectRunners.findByProject(world.projectId)).toStrictEqual({
      projectId: world.projectId,
      runnerId: 'runner-1',
      path: '/a',
    })

    await projectRunners.upsertMany('runner-2', [
      { projectId: world.projectId, path: '/b' },
    ])

    expect(await projectRunners.findByProject(world.projectId)).toStrictEqual({
      projectId: world.projectId,
      runnerId: 'runner-2',
      path: '/b',
    })
    expect(await prisma.projectRunner.count()).toBe(1)
  })

  it('findByProject returns null when no runner has the project', async () => {
    expect(await projectRunners.findByProject('nada')).toBeNull()
  })

  it('findByRunnerAndPath finds by the exact path of that runner', async () => {
    await runners.upsert(aRunner())
    await projectRunners.upsertMany('runner-1', [
      { projectId: world.projectId, path: '/a' },
    ])

    expect(
      await projectRunners.findByRunnerAndPath('runner-1', '/a'),
    ).toStrictEqual({
      projectId: world.projectId,
      runnerId: 'runner-1',
      path: '/a',
    })
    expect(
      await projectRunners.findByRunnerAndPath('runner-1', '/a/'),
    ).toBeNull()
    expect(
      await projectRunners.findByRunnerAndPath('runner-2', '/a'),
    ).toBeNull()
  })

  it('listByRunner lists the projects linked to the runner', async () => {
    await runners.upsert(aRunner())
    await prisma.project.create({
      data: { id: 'project-2', companyId: world.companyId, name: 'Outro' },
    })
    await projectRunners.upsertMany('runner-1', [
      { projectId: world.projectId, path: '/a' },
      { projectId: 'project-2', path: '/b' },
    ])

    const list = await projectRunners.listByRunner('runner-1')

    expect(list.map((p) => p.path).sort()).toStrictEqual(['/a', '/b'])
    expect(await projectRunners.listByRunner('runner-2')).toStrictEqual([])
  })

  it('deleteByProject unlinks the project and is a no-op when it is not linked', async () => {
    await runners.upsert(aRunner())
    await projectRunners.upsertMany('runner-1', [
      { projectId: world.projectId, path: '/a' },
    ])

    await projectRunners.deleteByProject(world.projectId)
    await projectRunners.deleteByProject(world.projectId)

    expect(await projectRunners.findByProject(world.projectId)).toBeNull()
  })
})

describe('runners lookups', () => {
  it('findLatestByUser lists the runners of the person, most recently seen first', async () => {
    await prisma.session.create({
      data: {
        id: 'session-2',
        userId: world.userId,
        deviceName: 'Outro',
        deviceKind: 'DESKTOP',
        lastUsedAt: NOW,
        absoluteExpiresAt: minutesFrom(NOW, 60),
      },
    })
    await runners.upsert(aRunner())
    await runners.upsert(
      aRunner({
        id: 'runner-2',
        sessionId: 'session-2',
        lastSeenAt: minutesFrom(NOW, 5),
      }),
    )

    const found = await runners.findLatestByUser(world.userId, [
      world.companyId,
    ])

    expect(found.map((r) => r.id)).toStrictEqual(['runner-2', 'runner-1'])
    expect(
      await runners.findLatestByUser(world.userId, ['outra']),
    ).toStrictEqual([])
    expect(
      await runners.findLatestByUser('outra', [world.companyId]),
    ).toStrictEqual([])
  })
})

describe('cloudCommands', () => {
  it('listPending excludes acked, oldest first', async () => {
    await runners.upsert(aRunner())
    await cloudCommands.enqueue({
      id: 'c2',
      runnerId: 'runner-1',
      type: 'run.start',
      payload: { n: 2 },
      createdAt: minutesFrom(NOW, 2),
    })
    await cloudCommands.enqueue({
      id: 'c1',
      runnerId: 'runner-1',
      type: 'run.start',
      payload: { n: 1 },
      createdAt: NOW,
    })
    await cloudCommands.enqueue({
      id: 'c3',
      runnerId: 'runner-1',
      type: 'run.cancel',
      payload: {},
      createdAt: minutesFrom(NOW, 3),
    })

    await cloudCommands.ack('runner-1', 'c3', minutesFrom(NOW, 4))

    const pending = await cloudCommands.listPending('runner-1')
    expect(pending.map((c) => c.id)).toStrictEqual(['c1', 'c2'])
    expect(pending[0]).toStrictEqual({
      id: 'c1',
      runnerId: 'runner-1',
      type: 'run.start',
      payload: { n: 1 },
      createdAt: NOW,
    })
  })

  it('ack ignores unknown ids and does not ack twice', async () => {
    await runners.upsert(aRunner())
    await cloudCommands.enqueue({
      id: 'c1',
      runnerId: 'runner-1',
      type: 'run.start',
      payload: {},
    })

    await cloudCommands.ack('runner-1', 'nada', NOW)
    await cloudCommands.ack('runner-1', 'c1', NOW)
    await cloudCommands.ack('runner-1', 'c1', minutesFrom(NOW, 9))

    const row = await prisma.cloudCommand.findUnique({ where: { id: 'c1' } })
    expect(row?.ackedAt).toEqual(NOW)
  })

  it('ack only touches commands of the given runner', async () => {
    await runners.upsert(aRunner())
    await cloudCommands.enqueue({
      id: 'c1',
      runnerId: 'runner-1',
      type: 'run.start',
      payload: {},
    })

    await cloudCommands.ack('outro-runner', 'c1', NOW)

    expect(await cloudCommands.listPending('runner-1')).toHaveLength(1)
  })

  it('retarget moves unacked commands of the given projects to the runner', async () => {
    await runners.upsert(aRunner())
    await prisma.session.create({
      data: {
        id: 'session-2',
        userId: world.userId,
        deviceName: 'Mac novo',
        deviceKind: 'DESKTOP',
        lastUsedAt: NOW,
        absoluteExpiresAt: minutesFrom(NOW, 60),
      },
    })
    await runners.upsert(aRunner({ id: 'runner-2', sessionId: 'session-2' }))
    await prisma.project.create({
      data: { id: 'project-2', companyId: world.companyId, name: 'Outro' },
    })
    const chatId = (
      await prisma.chat.create({
        data: {
          companyId: world.companyId,
          projectId: world.projectId,
          agentId: world.agentId,
          userId: world.userId,
        },
      })
    ).id
    await prisma.run.create({
      data: {
        id: 'run-p1',
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        chatId,
      },
    })
    const enqueue = (id: string, type: string, payload: object) =>
      cloudCommands.enqueue({ id, runnerId: 'runner-1', type, payload })
    await enqueue('chat-p1', 'chat.message', {
      type: 'chat.message',
      projectId: world.projectId,
      runId: 'run-p1',
    })
    await enqueue('cancel-p1', 'run.cancel', {
      type: 'run.cancel',
      runId: 'run-p1',
    })
    await enqueue('chat-p2', 'chat.message', {
      type: 'chat.message',
      projectId: 'project-2',
      runId: 'run-x',
    })
    await enqueue('acked-p1', 'chat.message', {
      type: 'chat.message',
      projectId: world.projectId,
    })
    await cloudCommands.ack('runner-1', 'acked-p1', NOW)

    expect(await cloudCommands.retarget('runner-2', [world.projectId])).toBe(2)
    expect(await cloudCommands.retarget('runner-2', [])).toBe(0)

    const moved = await cloudCommands.listPending('runner-2')
    expect(moved.map((c) => c.id).sort()).toStrictEqual([
      'cancel-p1',
      'chat-p1',
    ])
    expect(
      (await cloudCommands.listPending('runner-1')).map((c) => c.id),
    ).toStrictEqual(['chat-p2'])
  })
})
