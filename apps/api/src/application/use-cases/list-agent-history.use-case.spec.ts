import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { defineAbilityForPerson, type Role } from '@capricorn/authz'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ListAgentHistory } from './list-agent-history.use-case.js'

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 27, 12, minutes))

const person = (role: Role, projectIds: string[] = []) => ({
  ability: defineAbilityForPerson({
    kind: 'person',
    userId: 'u1',
    companyId: 'acme',
    role,
    projectIds,
  }),
  projectIds,
})

async function setup() {
  const repos = createInMemoryAgentRepositories()
  await seedAgentWorld(repos)
  repos.data.userNames.set('u1', 'Ana')
  repos.data.userNames.set('u2', 'Bia')
  const chat = async (projectId: string, userId: string, minutes: number) => {
    const { id } = await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId,
      agentId: 'agent-1',
      userId,
    })
    await repos.chatMessages.create({
      chatId: id,
      role: 'agent',
      text: `em ${projectId} às ${minutes}`,
      status: 'done',
      createdAt: at(minutes),
    })
    return id
  }
  const site = await chat('p1', 'u1', 1)
  const app = await chat('p2', 'u2', 5)
  return { repos, site, app, useCase: new ListAgentHistory(repos) }
}

describe('ListAgentHistory', () => {
  it('lists the agent chats most recent first for who reads every project', async () => {
    const { site, app, useCase } = await setup()

    const items = await useCase.execute({
      ...person('admin'),
      companyId: 'acme',
      agentId: 'agent-1',
      limit: 20,
    })

    expect(items).toEqual([
      {
        chatId: app,
        projectId: 'p2',
        projectName: 'App',
        personName: 'Bia',
        lastMessage: 'em p2 às 5',
        at: at(5),
      },
      {
        chatId: site,
        projectId: 'p1',
        projectName: 'Site',
        personName: 'Ana',
        lastMessage: 'em p1 às 1',
        at: at(1),
      },
    ])
  })

  it('history hides chats of projects the member is not in', async () => {
    const { site, useCase } = await setup()

    const items = await useCase.execute({
      ...person('member', ['p1', 'p-beta']),
      companyId: 'acme',
      agentId: 'agent-1',
      limit: 20,
    })
    const none = await useCase.execute({
      ...person('member'),
      companyId: 'acme',
      agentId: 'agent-1',
      limit: 20,
    })

    expect(items.map((i) => i.chatId)).toEqual([site])
    expect(none).toEqual([])
  })

  it('agent of another company → 404', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({
        ...person('owner'),
        companyId: 'acme',
        agentId: 'agent-beta',
        limit: 20,
      }),
    ).rejects.toEqual(new AuthError('not_found', 'Agente não encontrado.'))
  })
})
