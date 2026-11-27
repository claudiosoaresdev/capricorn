import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaRunnerRequestRepositories } from './prisma-runner-request.repository.ts'

const prisma = createTestPrisma()
const { runnerRequests } = createPrismaRunnerRequestRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>

function aRequest(overrides = {}) {
  return {
    id: 'req-1',
    runnerId: 'runner-1',
    userId: world.userId,
    companyId: world.companyId,
    kind: 'folder.pick',
    payload: { hint: 'x' },
    createdAt: NOW,
    expiresAt: minutesFrom(NOW, 5),
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  await prisma.runner.create({
    data: {
      id: 'runner-1',
      companyId: world.companyId,
      userId: world.userId,
      sessionId: world.sessionId,
      name: 'Mac',
      lastSeenAt: NOW,
    },
  })
})
afterAll(() => prisma.$disconnect())

describe('runnerRequests', () => {
  it('create stores a pending request and findById reads it back', async () => {
    const created = await runnerRequests.create(aRequest())

    expect(created).toStrictEqual({
      ...aRequest(),
      status: 'pending',
      result: null,
      errorCode: null,
      errorMessage: null,
      completedAt: null,
    })
    expect(await runnerRequests.findById('req-1')).toStrictEqual(created)
  })

  it('findById returns null when the request does not exist', async () => {
    expect(await runnerRequests.findById('nada')).toBeNull()
  })

  it('complete stores the result of a pending request', async () => {
    await runnerRequests.create(aRequest())

    const changed = await runnerRequests.complete(
      'req-1',
      'runner-1',
      { status: 'done', result: { path: '/a' } },
      minutesFrom(NOW, 1),
    )

    expect(changed).toBe(true)
    expect(await runnerRequests.findById('req-1')).toMatchObject({
      status: 'done',
      result: { path: '/a' },
      completedAt: minutesFrom(NOW, 1),
    })
  })

  it('complete stores the error of a failed request', async () => {
    await runnerRequests.create(aRequest())

    const changed = await runnerRequests.complete(
      'req-1',
      'runner-1',
      {
        status: 'failed',
        errorCode: 'FS_PERMISSION',
        errorMessage: 'sem acesso',
      },
      minutesFrom(NOW, 1),
    )

    expect(changed).toBe(true)
    expect(await runnerRequests.findById('req-1')).toMatchObject({
      status: 'failed',
      errorCode: 'FS_PERMISSION',
      errorMessage: 'sem acesso',
    })
  })

  it('complete ignores a request of another runner', async () => {
    await runnerRequests.create(aRequest())

    const changed = await runnerRequests.complete(
      'req-1',
      'outro-runner',
      { status: 'done', result: {} },
      minutesFrom(NOW, 1),
    )

    expect(changed).toBe(false)
    expect((await runnerRequests.findById('req-1'))?.status).toBe('pending')
  })

  it('complete ignores an expired request', async () => {
    await runnerRequests.create(aRequest({ expiresAt: minutesFrom(NOW, 1) }))

    const changed = await runnerRequests.complete(
      'req-1',
      'runner-1',
      { status: 'done', result: {} },
      minutesFrom(NOW, 2),
    )

    expect(changed).toBe(false)
    expect((await runnerRequests.findById('req-1'))?.status).toBe('pending')
  })

  it('complete does not complete twice', async () => {
    await runnerRequests.create(aRequest())
    const outcome = { status: 'done' as const, result: { n: 1 } }
    await runnerRequests.complete('req-1', 'runner-1', outcome, NOW)

    const again = await runnerRequests.complete(
      'req-1',
      'runner-1',
      { status: 'done', result: { n: 2 } },
      minutesFrom(NOW, 1),
    )

    expect(again).toBe(false)
    expect((await runnerRequests.findById('req-1'))?.result).toStrictEqual({
      n: 1,
    })
  })
})
