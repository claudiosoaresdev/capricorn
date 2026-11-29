import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { type FeedWorld, seedFeedWorld } from '../../testing/feed-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { PLAN_NOW, planDeps, planHub } from '../../testing/plan-world.js'
import { DispatchMentions } from './dispatch-mentions.use-case.js'
import { PostToFeed } from './post-to-feed.use-case.js'

let repos: InMemoryAgentRepositories
let world: FeedWorld
let deps: ReturnType<typeof planDeps>
let useCase: PostToFeed

const input = (
  overrides: Partial<Parameters<PostToFeed['execute']>[0]> = {},
) => ({
  ability: abilityOf('member', ['p1']),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  threadId: world.searchThread.id,
  text: '@Vex, prioriza os termos de instalação',
  ...overrides,
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  world = await seedFeedWorld(repos)
  deps = planDeps(repos, { audit: new RecordingAuditLog(), hub: planHub() })
  useCase = new PostToFeed(deps)
})

describe('PostToFeed', () => {
  it('person mentions @Vex → post, mention and later a reply run', async () => {
    const result = await useCase.execute(input())

    expect(result).toStrictEqual({
      post: {
        id: expect.any(String),
        type: 'message',
        author: { kind: 'person', userId: 'user-ana', name: 'Ana' },
        text: '@Vex, prioriza os termos de instalação',
        targetSquad: null,
        approvalId: null,
        createdAt: PLAN_NOW.toISOString(),
      },
      mentioned: [{ agentId: 'vex', name: 'Vex' }],
    })
    expect(repos.data.feedPosts.at(-1)).toMatchObject({
      id: result.post.id,
      threadId: world.searchThread.id,
      authorKind: 'person',
      authorUserId: 'user-ana',
      authorAgentId: null,
    })
    expect(repos.data.feedMentions).toEqual([
      expect.objectContaining({
        postId: result.post.id,
        threadId: world.searchThread.id,
        projectId: 'p1',
        agentId: 'vex',
        deliveredRunId: null,
      }),
    ])

    // a resposta entra no próximo turno do Vex (a rodada do varredor)
    await new DispatchMentions(deps).execute()

    const [sent] = deps.hub.sent
    expect(sent!.command.payload).toMatchObject({
      type: 'task.assign',
      agentId: 'vex',
      role: 'reply',
      threadId: world.searchThread.id,
    })
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBe(
      (sent!.command.payload as { runId: string }).runId,
    )
  })

  it('mention of a name outside the list stays plain text', async () => {
    // Rui e Vera são da empresa, mas sem tarefa no projeto; Zé não existe
    const result = await useCase.execute(
      input({ text: '@Rui e @Vera, vejam isso; @Zé também' }),
    )

    expect(result.mentioned).toEqual([])
    expect(result.post.text).toBe('@Rui e @Vera, vejam isso; @Zé também')
    expect(repos.data.feedMentions).toEqual([])
  })

  it('several mentions in text order, each agent once, the Capri included', async () => {
    const result = await useCase.execute(
      input({
        threadId: world.general.id,
        text: '@vex e @Capri, olhem; @Vex de novo',
      }),
    )

    expect(result.mentioned).toEqual([
      { agentId: 'vex', name: 'Vex' },
      { agentId: 'capri', name: 'Capri' },
    ])
    expect(repos.data.feedMentions.map((m) => m.agentId)).toEqual([
      'vex',
      'capri',
    ])
  })

  it('a thread of another project → 404', async () => {
    const other = await repos.feed.findOrCreateGeneral('acme', 'p2')

    await expect(
      useCase.execute(input({ threadId: other.id })),
    ).rejects.toMatchObject(
      new AuthError('not_found', 'Thread não encontrada.'),
    )
    expect(repos.data.feedPosts).toEqual([])
  })

  it('member outside the project → 404', async () => {
    await expect(
      useCase.execute(input({ ability: abilityOf('member', ['p2']) })),
    ).rejects.toMatchObject(
      new AuthError('not_found', 'Projeto não encontrado.'),
    )
    expect(repos.data.feedPosts).toEqual([])
  })
})
