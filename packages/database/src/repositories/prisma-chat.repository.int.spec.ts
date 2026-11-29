import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  minutesFrom,
  NOW,
  seedAgentWorld,
  seedUser,
} from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaChatRepositories } from './prisma-chat.repository.ts'

const prisma = createTestPrisma()
const { chats, chatMessages } = createPrismaChatRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>
const key = () => ({
  companyId: world.companyId,
  projectId: world.projectId,
  agentId: world.agentId,
  userId: world.userId,
})

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
})
afterAll(() => prisma.$disconnect())

describe('chats', () => {
  it('findOrCreate is idempotent', async () => {
    const [a, b] = await Promise.all([
      chats.findOrCreate(key()),
      chats.findOrCreate(key()),
    ])
    const c = await chats.findOrCreate(key())

    expect(a.id).toBe(b.id)
    expect(c).toStrictEqual(a)
    expect(a).toMatchObject(key())
    expect(await prisma.chat.count()).toBe(1)
  })

  it('findByKey finds the chat of (project, agent, person) without creating one', async () => {
    const { companyId: _companyId, ...unique } = key()
    expect(await chats.findByKey(unique)).toBeNull()
    expect(await prisma.chat.count()).toBe(0)

    const created = await chats.findOrCreate(key())

    expect(await chats.findByKey(unique)).toStrictEqual(created)
    expect(await chats.findByKey({ ...unique, userId: 'outra' })).toBeNull()
  })

  it('findById returns the chat or null', async () => {
    expect(await chats.findById('nope')).toBeNull()

    const created = await chats.findOrCreate(key())

    expect(await chats.findById(created.id)).toStrictEqual(created)
  })
})

describe('chatMessages', () => {
  it('creates and lists the latest messages oldest first', async () => {
    const chat = await chats.findOrCreate(key())
    for (let i = 1; i <= 5; i++) {
      await chatMessages.create({
        id: `m${i}`,
        chatId: chat.id,
        role: i % 2 ? 'person' : 'agent',
        text: `msg ${i}`,
        status: 'done',
        createdAt: minutesFrom(NOW, i),
      })
    }

    const list = await chatMessages.listByChat(chat.id, 3)

    expect(list.map((m) => m.id)).toStrictEqual(['m3', 'm4', 'm5'])
    expect(list[0]).toStrictEqual({
      id: 'm3',
      chatId: chat.id,
      role: 'person',
      text: 'msg 3',
      status: 'done',
      runId: null,
      createdAt: minutesFrom(NOW, 3),
    })
  })

  it('create returns the message with its defaults', async () => {
    const chat = await chats.findOrCreate(key())

    const message = await chatMessages.create({
      chatId: chat.id,
      role: 'person',
      text: 'oi',
      status: 'queued',
    })

    expect(message).toMatchObject({
      chatId: chat.id,
      role: 'person',
      text: 'oi',
      status: 'queued',
      runId: null,
    })
    expect(message.id).toEqual(expect.any(String))
  })

  it('updateStatus changes status and optionally the run', async () => {
    const chat = await chats.findOrCreate(key())
    const message = await chatMessages.create({
      chatId: chat.id,
      role: 'person',
      text: 'oi',
      status: 'queued',
    })

    await chatMessages.updateStatus(message.id, 'delivered', 'run-1')
    expect((await chatMessages.listByChat(chat.id, 10))[0]).toMatchObject({
      status: 'delivered',
      runId: 'run-1',
    })

    await chatMessages.updateStatus(message.id, 'done')
    expect((await chatMessages.listByChat(chat.id, 10))[0]).toMatchObject({
      status: 'done',
      runId: 'run-1',
    })
  })

  it('updateStatusByRun changes only the messages of that run and role', async () => {
    const chat = await chats.findOrCreate(key())
    const person = await chatMessages.create({
      chatId: chat.id,
      role: 'person',
      text: 'oi',
      status: 'queued',
      runId: 'run-1',
    })
    const other = await chatMessages.create({
      chatId: chat.id,
      role: 'person',
      text: 'outra',
      status: 'queued',
      runId: 'run-2',
    })
    const agent = await chatMessages.create({
      chatId: chat.id,
      role: 'agent',
      text: 'olá',
      status: 'done',
      runId: 'run-1',
    })

    await chatMessages.updateStatusByRun('run-1', 'person', 'delivered')

    const byId = new Map(
      (await chatMessages.listByChat(chat.id, 10)).map((m) => [m.id, m]),
    )
    expect(byId.get(person.id)?.status).toBe('delivered')
    expect(byId.get(other.id)?.status).toBe('queued')
    expect(byId.get(agent.id)?.status).toBe('done')
  })
})

describe('chats.listByAgent', () => {
  async function chatWith(
    projectId: string,
    userId: string,
    messages: { text: string; minutes: number }[],
  ) {
    const chat = await chats.findOrCreate({
      companyId: world.companyId,
      projectId,
      agentId: world.agentId,
      userId,
    })
    for (const { text, minutes } of messages) {
      await chatMessages.create({
        chatId: chat.id,
        role: 'person',
        text,
        status: 'done',
        createdAt: minutesFrom(NOW, minutes),
      })
    }
    return chat
  }

  beforeEach(async () => {
    await prisma.project.create({
      data: { id: 'project-2', companyId: world.companyId, name: 'App' },
    })
    await seedUser(prisma, {
      id: 'user-bia',
      email: 'bia@exemplo.com',
      name: 'Bia',
    })
  })

  it('lists chats with their last message, most recent first, up to limit', async () => {
    const site = await chatWith(world.projectId, world.userId, [
      { text: 'primeira', minutes: 1 },
      { text: 'última do site', minutes: 5 },
    ])
    const app = await chatWith('project-2', 'user-bia', [
      { text: 'do app', minutes: 9 },
    ])
    await chatWith('project-2', world.userId, [{ text: 'antiga', minutes: 0 }])

    const list = await chats.listByAgent(world.agentId, { limit: 2 })

    expect(list).toStrictEqual([
      {
        chatId: app.id,
        projectId: 'project-2',
        projectName: 'App',
        userId: 'user-bia',
        userName: 'Bia',
        lastMessage: 'do app',
        at: minutesFrom(NOW, 9),
      },
      {
        chatId: site.id,
        projectId: world.projectId,
        projectName: 'Site',
        userId: world.userId,
        userName: 'Ana',
        lastMessage: 'última do site',
        at: minutesFrom(NOW, 5),
      },
    ])
  })

  it('keeps only the given projects and skips chats without messages', async () => {
    await chatWith(world.projectId, world.userId, [
      { text: 'site', minutes: 1 },
    ])
    await chatWith('project-2', world.userId, [{ text: 'app', minutes: 2 }])
    await chatWith('project-2', 'user-bia', [])

    const list = await chats.listByAgent(world.agentId, {
      projectIds: [world.projectId],
      limit: 10,
    })
    const app = await chats.listByAgent(world.agentId, {
      projectIds: ['project-2'],
      limit: 10,
    })

    expect(list.map((c) => c.lastMessage)).toStrictEqual(['site'])
    expect(app.map((c) => c.lastMessage)).toStrictEqual(['app'])
    expect(await chats.listByAgent('outro', { limit: 10 })).toStrictEqual([])
  })
})
