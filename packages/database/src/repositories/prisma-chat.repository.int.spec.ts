import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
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
})
