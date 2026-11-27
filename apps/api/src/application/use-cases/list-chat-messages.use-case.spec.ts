import { beforeEach, describe, expect, it } from 'vitest'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { RunHub } from '../services/run-hub.js'
import { ListChatMessages } from './list-chat-messages.use-case.js'

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let useCase: ListChatMessages

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  useCase = new ListChatMessages({ ...repos, hub })
  await seedAgentWorld(repos)
})

const input = (
  overrides: Partial<Parameters<ListChatMessages['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  agentId: 'agent-1',
  limit: 50,
  ...overrides,
})

describe('ListChatMessages', () => {
  it('chat not started yet: empty list, without creating the chat', async () => {
    const result = await useCase.execute(input())

    expect(result).toEqual({
      messages: [],
      // offline: os 2 agentes da Acme estão parados
      runner: { online: false, stoppedAgents: 2 },
    })
    expect(repos.data.chats.size).toBe(0)
  })

  it('latest `limit` messages oldest first, only of this person', async () => {
    const mine = await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-ana',
    })
    const someoneElse = await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-bia',
    })
    await repos.chatMessages.create({
      chatId: someoneElse.id,
      role: 'person',
      text: 'da Bia',
      status: 'queued',
    })
    for (let i = 1; i <= 4; i++) {
      await repos.chatMessages.create({
        chatId: mine.id,
        role: i % 2 ? 'person' : 'agent',
        text: `msg ${i}`,
        status: 'done',
        runId: `run-${i}`,
      })
    }
    hub.attach('runner-1', { send: () => undefined })

    const result = await useCase.execute(input({ limit: 3 }))

    expect(result.messages.map((m) => m.text)).toEqual([
      'msg 2',
      'msg 3',
      'msg 4',
    ])
    expect(result.messages[0]).toEqual({
      id: expect.any(String),
      role: 'agent',
      text: 'msg 2',
      status: 'done',
      runId: 'run-2',
      createdAt: expect.any(Date),
    })
    expect(result.runner).toEqual({ online: true, stoppedAgents: 0 })
  })

  it('project without runner: offline, every agent of the company stopped', async () => {
    hub.attach('runner-1', { send: () => undefined })

    const result = await useCase.execute(input({ projectId: 'p2' }))

    expect(result.runner).toEqual({ online: false, stoppedAgents: 2 })
  })

  it('member outside project gets 404', async () => {
    await expect(
      useCase.execute(input({ ability: abilityOf('member', []) })),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})
