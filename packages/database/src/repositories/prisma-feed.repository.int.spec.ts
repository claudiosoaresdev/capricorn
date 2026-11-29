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

  it('listPosts after (date, id): posts of the same millisecond are not skipped', async () => {
    for (const id of ['post-a', 'post-b', 'post-c']) {
      await feed.createPost(aPost(threadId, { id, text: id, createdAt: NOW }))
    }

    const sameMs = await feed.listPosts(threadId, {
      after: NOW,
      afterId: 'post-a',
      limit: 5,
    })
    // só a data: os do mesmo milissegundo ficariam de fora
    const dateOnly = await feed.listPosts(threadId, { after: NOW, limit: 5 })

    expect(sameMs.map((p) => p.id)).toEqual(['post-b', 'post-c'])
    expect(dateOnly).toEqual([])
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

describe('feed open mentions', () => {
  it('listOpenMentions: person mentions of the thread still waiting or with a live reply', async () => {
    const thread = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    const other = await feed.createTaskThread(
      world.companyId,
      world.projectId,
      taskId,
    )
    for (const [id, name] of [
      ['a-2', 'Iara'],
      ['a-3', 'Kim'],
      ['a-4', 'Bia'],
    ] as const) {
      await prisma.agent.create({
        data: { id, companyId: world.companyId, name, nameKey: id },
      })
    }
    const person = await feed.createPost(
      aPost(thread.id, {
        authorKind: 'person',
        authorAgentId: null,
        authorUserId: world.userId,
      }),
    )
    const byAgent = await feed.createPost(aPost(thread.id))
    const elsewhere = await feed.createPost(
      aPost(other.id, {
        authorKind: 'person',
        authorAgentId: null,
        authorUserId: world.userId,
      }),
    )
    const run = (
      id: string,
      agentId: string,
      status: 'RUNNING' | 'QUEUED' | 'COMPLETED',
    ) =>
      prisma.run.create({
        data: {
          id,
          companyId: world.companyId,
          projectId: world.projectId,
          agentId,
          threadId: thread.id,
          taskRole: 'reply',
          status,
        },
      })
    await run('r-run', world.agentId, 'RUNNING')
    await run('r-queue', 'a-2', 'QUEUED')
    await run('r-done', 'a-3', 'COMPLETED')
    const mention = (
      postId: string,
      threadId: string,
      agentId: string,
      minute: number,
    ) => ({
      postId,
      threadId,
      projectId: world.projectId,
      agentId,
      createdAt: minutesFrom(NOW, minute),
    })
    await feed.createMentions([
      mention(person!.id, thread.id, world.agentId, 1),
      mention(person!.id, thread.id, 'a-2', 2),
      mention(person!.id, thread.id, 'a-3', 3),
      mention(person!.id, thread.id, 'a-4', 4),
      // menção feita por agente (pedido de ajuda) e de outra thread: fora
      mention(byAgent!.id, thread.id, 'a-2', 5),
      mention(elsewhere!.id, other.id, 'a-4', 6),
      // antes do corte (`since`): fora
      mention(person!.id, thread.id, 'a-4', -2),
    ])
    const ids = new Map(
      (await feed.listPendingMentions()).map((m) => [
        `${m.postId}:${m.agentId}`,
        m.id,
      ]),
    )
    await feed.markMentionsDelivered(
      [ids.get(`${person!.id}:${world.agentId}`)!],
      'r-run',
    )
    await feed.markMentionsDelivered([ids.get(`${person!.id}:a-2`)!], 'r-queue')
    await feed.markMentionsDelivered([ids.get(`${person!.id}:a-3`)!], 'r-done')

    expect(
      await feed.listOpenMentions(thread.id, minutesFrom(NOW, 0)),
    ).toStrictEqual([
      {
        agentId: world.agentId,
        run: { id: 'r-run', status: 'running' },
        createdAt: minutesFrom(NOW, 1),
      },
      {
        agentId: 'a-2',
        run: { id: 'r-queue', status: 'queued' },
        createdAt: minutesFrom(NOW, 2),
      },
      { agentId: 'a-4', run: null, createdAt: minutesFrom(NOW, 4) },
    ])
  })
})

describe('feed replies', () => {
  /** Uma execução de resposta (`reply`) na thread, já com status e texto. */
  async function replyRun(
    id: string,
    threadId: string | null,
    fields: {
      status?: 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'RUNNING'
      resultText?: string | null
      taskRole?: string
      createdAt?: Date
    } = {},
  ) {
    await prisma.run.create({
      data: {
        id,
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        chatId: null,
        threadId,
        taskRole: fields.taskRole ?? 'reply',
        status: fields.status ?? 'COMPLETED',
        resultText:
          fields.resultText === undefined ? 'Feito.' : fields.resultText,
        createdAt: fields.createdAt ?? NOW,
      },
    })
  }

  it('listUnpostedReplies: ended replies not answered yet, oldest first, flagging help requests', async () => {
    const thread = await feed.findOrCreateGeneral(
      world.companyId,
      world.projectId,
    )
    await replyRun('reply-new', thread.id, {
      createdAt: minutesFrom(NOW, 2),
    })
    await replyRun('reply-help', thread.id, { createdAt: NOW })
    // um pedido de permissão da execução (post com o runId) não é a resposta: ela ainda entra
    await replyRun('reply-approval', thread.id, {
      createdAt: minutesFrom(NOW, 3),
    })
    await feed.createPost(
      aPost(thread.id, { type: 'approval', runId: 'reply-approval' }),
    )
    // terminou mal: entra (o caso de uso posta o aviso)
    await replyRun('reply-failed', thread.id, {
      status: 'FAILED',
      createdAt: minutesFrom(NOW, 4),
    })
    await replyRun('reply-cancelled', thread.id, {
      status: 'CANCELLED',
      createdAt: minutesFrom(NOW, 5),
    })
    await replyRun('reply-blank', thread.id, {
      resultText: '  ',
      createdAt: minutesFrom(NOW, 6),
    })
    // fora: já respondida pelo varredor, já avisada, o agente respondeu com feed_post (mensagem
    // ou decisão), rodando, outro papel, thread apagada
    await replyRun('reply-posted', thread.id)
    await feed.createPost(
      aPost(thread.id, {
        runId: 'reply-posted',
        eventId: 'reply:reply-posted',
      }),
    )
    await replyRun('reply-warned', thread.id, { status: 'FAILED' })
    await feed.createPost(
      aPost(thread.id, {
        type: 'system',
        authorKind: 'system',
        authorAgentId: null,
        runId: 'reply-warned',
        eventId: 'reply-failed:reply-warned',
      }),
    )
    await replyRun('reply-said', thread.id)
    await feed.createPost(aPost(thread.id, { runId: 'reply-said' }))
    await replyRun('reply-decided', thread.id)
    await feed.createPost(
      aPost(thread.id, { type: 'decision', runId: 'reply-decided' }),
    )
    await replyRun('reply-running', thread.id, { status: 'RUNNING' })
    await replyRun('work-run', thread.id, { taskRole: 'work' })
    await replyRun('reply-orphan', null)
    // a menção de um pedido de ajuda entregue à `reply-help`; uma mensagem comum à `reply-new`
    const help = await feed.createPost(
      aPost(thread.id, { type: 'help_request', authorKind: 'agent' }),
    )
    const plain = await feed.createPost(aPost(thread.id))
    await feed.createMentions([
      {
        postId: help!.id,
        threadId: thread.id,
        projectId: world.projectId,
        agentId: world.agentId,
      },
      {
        postId: plain!.id,
        threadId: thread.id,
        projectId: world.projectId,
        agentId: world.agentId,
      },
    ])
    const pending = await feed.listPendingMentions()
    const of = (postId: string) => pending.find((m) => m.postId === postId)!.id
    await feed.markMentionsDelivered([of(help!.id)], 'reply-help')
    await feed.markMentionsDelivered([of(plain!.id)], 'reply-new')

    const replies = await feed.listUnpostedReplies()

    expect(
      replies.map(({ run, answersHelpRequest }) => [
        run.id,
        answersHelpRequest,
      ]),
    ).toEqual([
      ['reply-help', true],
      ['reply-new', false],
      ['reply-approval', false],
      ['reply-failed', false],
      ['reply-cancelled', false],
      ['reply-blank', false],
    ])
    expect(replies[0]!.run).toMatchObject({
      taskRole: 'reply',
      status: 'completed',
      threadId: thread.id,
      resultText: 'Feito.',
      costUsd: 0,
    })
  })

  it('listUnpostedReplies is empty when nothing is waiting', async () => {
    expect(await feed.listUnpostedReplies()).toEqual([])
  })
})
