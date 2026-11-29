import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import {
  createPrismaFeedRepository,
  type NewPost,
} from './prisma-feed.repository.ts'
import { createPrismaPlanRepository } from './prisma-plan.repository.ts'

const prisma = createTestPrisma()
const { feed } = createPrismaFeedRepository(prisma)
const { plans } = createPrismaPlanRepository(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>
let taskId: string

function aPost(threadId: string, overrides: Partial<NewPost> = {}): NewPost {
  return {
    threadId,
    type: 'message',
    authorKind: 'agent',
    authorAgentId: world.agentId,
    text: 'Oi, @Zé',
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  const chat = await prisma.chat.create({
    data: {
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: world.agentId,
      userId: world.userId,
    },
  })
  await prisma.run.create({
    data: {
      id: 'run-p1',
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: world.agentId,
      chatId: chat.id,
    },
  })
  await plans.createDraft({
    companyId: world.companyId,
    projectId: world.projectId,
    chatId: chat.id,
    proposedByRunId: 'run-p1',
    slug: 'plano',
    title: 'Plano',
    summary: '',
    estimateUsd: 0,
    estimateMinutes: 10,
    createdByUserId: world.userId,
    tasks: [{ n: 1, kind: 'work', title: 'T1', acceptance: 'A1' }],
  })
  taskId = (await plans.listByProject(world.projectId))[0]!.tasks[0]!.id
})
afterAll(() => prisma.$disconnect())

describe('feed threads', () => {
  it('general thread is created once per project', async () => {
    const results = await Promise.all([
      feed.findOrCreateGeneral(world.companyId, world.projectId),
      feed.findOrCreateGeneral(world.companyId, world.projectId),
      feed.findOrCreateGeneral(world.companyId, world.projectId),
    ])

    expect(new Set(results.map((t) => t.id)).size).toBe(1)
    expect(results[0]).toMatchObject({
      companyId: world.companyId,
      projectId: world.projectId,
      taskId: null,
      generalOf: world.projectId,
    })
    expect(await prisma.feedThread.count()).toBe(1)
    expect(await feed.findThread(results[0]!.id)).toStrictEqual(results[0])
    expect(await feed.findThread('nada')).toBeNull()
  })

  it('task thread is created once per task', async () => {
    const [a, b] = await Promise.all([
      feed.createTaskThread(world.companyId, world.projectId, taskId),
      feed.createTaskThread(world.companyId, world.projectId, taskId),
    ])

    expect(a!.id).toBe(b!.id)
    expect(a).toMatchObject({ taskId, generalOf: null })
  })

  it('other errors propagate', async () => {
    await expect(
      feed.createTaskThread(world.companyId, world.projectId, 'nada'),
    ).rejects.toThrow()
    await expect(
      feed.findOrCreateGeneral('nada', world.projectId),
    ).rejects.toThrow()
  })

  it('listThreads counts the posts and brings the last one, latest activity first', async () => {
    const general = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    const task = await feed.createTaskThread(
      world.companyId,
      world.projectId,
      taskId,
    )
    await feed.createPost(aPost(task.id, { createdAt: minutesFrom(NOW, 1) }))
    await feed.createPost(aPost(general.id, { createdAt: minutesFrom(NOW, 2) }))
    const last = await feed.createPost(
      aPost(general.id, { text: 'último', createdAt: minutesFrom(NOW, 3) }),
    )

    const threads = await feed.listThreads(world.projectId)

    expect(threads.map((t) => [t.id, t.postCount])).toEqual([
      [general.id, 2],
      [task.id, 1],
    ])
    expect(threads[0]!.lastPost).toStrictEqual(last)
    expect(await feed.listThreads('outro')).toEqual([])
  })

  it('a thread without posts has no last post and counts by its creation', async () => {
    const general = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    const task = await feed.createTaskThread(
      world.companyId,
      world.projectId,
      taskId,
    )
    await prisma.feedThread.update({
      where: { id: general.id },
      data: { createdAt: minutesFrom(NOW, -5) },
    })
    await prisma.feedThread.update({
      where: { id: task.id },
      data: { createdAt: NOW },
    })

    const threads = await feed.listThreads(world.projectId)

    expect(threads.map((t) => t.id)).toEqual([task.id, general.id])
    expect(threads[0]).toMatchObject({ postCount: 0, lastPost: null })
  })
})

describe('feed posts', () => {
  let threadId: string

  beforeEach(async () => {
    threadId = (
      await feed.findOrCreateGeneral(world.companyId, world.projectId)
    ).id
  })

  it('createPost stores every field', async () => {
    const post = await feed.createPost({
      threadId,
      type: 'help_request',
      authorKind: 'agent',
      authorAgentId: world.agentId,
      text: 'Ajuda?',
      targetSquadId: 'squad-x',
      approvalId: 'approval-1',
      runId: 'run-p1',
      eventId: 'ev-1',
      createdAt: NOW,
    })

    expect(post).toStrictEqual({
      id: post!.id,
      threadId,
      type: 'help_request',
      authorKind: 'agent',
      authorAgentId: world.agentId,
      authorUserId: null,
      text: 'Ajuda?',
      targetSquadId: 'squad-x',
      approvalId: 'approval-1',
      runId: 'run-p1',
      eventId: 'ev-1',
      createdAt: NOW,
    })
  })

  it('createPost with a repeated eventId returns null', async () => {
    const first = await feed.createPost(aPost(threadId, { eventId: 'ev-1' }))
    const again = await feed.createPost(
      aPost(threadId, { eventId: 'ev-1', text: 'outra' }),
    )

    expect(first).not.toBeNull()
    expect(again).toBeNull()
    expect(await prisma.feedPost.count()).toBe(1)
  })

  it('listPosts brings the latest page in order, or the posts after a date', async () => {
    for (const minute of [1, 2, 3, 4]) {
      await feed.createPost(
        aPost(threadId, {
          authorKind: 'person',
          authorAgentId: null,
          authorUserId: world.userId,
          text: `p${minute}`,
          createdAt: minutesFrom(NOW, minute),
        }),
      )
    }

    const page = await feed.listPosts(threadId, { limit: 3 })
    expect(page.map((p) => p.text)).toEqual(['p2', 'p3', 'p4'])
    expect(page[0]).toMatchObject({
      authorKind: 'person',
      authorUserId: world.userId,
    })

    const after = await feed.listPosts(threadId, {
      after: minutesFrom(NOW, 1),
      limit: 2,
    })
    expect(after.map((p) => p.text)).toEqual(['p2', 'p3'])
  })
})

describe('feed mentions', () => {
  it('listPendingMentions skips delivered', async () => {
    const thread = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    const post = await feed.createPost(aPost(thread.id))
    await prisma.agent.create({
      data: {
        id: 'agent-2',
        companyId: world.companyId,
        name: 'Iara',
        nameKey: 'iara',
      },
    })
    await feed.createMentions([
      {
        postId: post!.id,
        threadId: thread.id,
        projectId: world.projectId,
        agentId: world.agentId,
        createdAt: NOW,
      },
      {
        postId: post!.id,
        threadId: thread.id,
        projectId: world.projectId,
        agentId: 'agent-2',
        createdAt: minutesFrom(NOW, 1),
      },
    ])
    const [first, second] = await feed.listPendingMentions()
    expect(first).toStrictEqual({
      id: first!.id,
      postId: post!.id,
      threadId: thread.id,
      projectId: world.projectId,
      agentId: world.agentId,
      deliveredRunId: null,
      createdAt: NOW,
    })

    expect(await feed.markMentionsDelivered([first!.id], 'run-p1')).toBe(1)
    // de novo: já entregue, não conta
    expect(await feed.markMentionsDelivered([first!.id], 'run-x')).toBe(0)

    expect((await feed.listPendingMentions()).map((m) => m.id)).toEqual([
      second!.id,
    ])
    await feed.createMentions([])
  })

  it('a retried post does not repeat its mentions', async () => {
    const thread = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    const post = await feed.createPost(aPost(thread.id))
    const mention = {
      postId: post!.id,
      threadId: thread.id,
      projectId: world.projectId,
      agentId: world.agentId,
    }

    await feed.createMentions([mention])
    await feed.createMentions([mention, mention])

    expect(await feed.listPendingMentions()).toHaveLength(1)
  })
})
