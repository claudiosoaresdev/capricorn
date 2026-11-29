import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FEED_PAGE_SIZE } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import {
  type FeedWorld,
  seedFeedWorld,
  seedPost,
} from '../../testing/feed-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { planDeps } from '../../testing/plan-world.js'
import { ListFeedPosts } from './list-feed-posts.use-case.js'

let repos: InMemoryAgentRepositories
let world: FeedWorld
let useCase: ListFeedPosts
let deps: ReturnType<typeof planDeps>

const input = (
  overrides: Partial<Parameters<ListFeedPosts['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  threadId: world.searchThread.id,
  ...overrides,
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  world = await seedFeedWorld(repos)
  deps = planDeps(repos, { audit: new RecordingAuditLog() })
  useCase = new ListFeedPosts(deps)
})

describe('ListFeedPosts', () => {
  it('posts after a timestamp are paged', async () => {
    for (let minute = 1; minute <= FEED_PAGE_SIZE + 5; minute++) {
      await seedPost(repos, world.searchThread.id, minute)
    }

    const latest = await useCase.execute(input())
    const after = await useCase.execute(
      input({ after: new Date('2026-11-29T12:02:00Z') }),
    )

    // sem `after`: a última página, mais antigos primeiro
    expect(latest.posts).toHaveLength(FEED_PAGE_SIZE)
    expect(latest.posts[0]!.text).toBe('post 6')
    expect(latest.posts.at(-1)!.text).toBe(`post ${FEED_PAGE_SIZE + 5}`)
    // com `after`: os primeiros depois da data
    expect(after.posts).toHaveLength(FEED_PAGE_SIZE)
    expect(after.posts[0]!.text).toBe('post 3')
    expect(after.posts.at(-1)!.text).toBe(`post ${FEED_PAGE_SIZE + 2}`)
  })

  it('a cursor (date, id) does not skip posts of the same millisecond', async () => {
    for (const id of ['post-a', 'post-b', 'post-c']) {
      await seedPost(repos, world.searchThread.id, 1, { id, text: id })
    }
    const at = new Date('2026-11-29T12:01:00Z')

    const { posts } = await useCase.execute(
      input({ after: at, afterId: 'post-a' }),
    )
    const dateOnly = await useCase.execute(input({ after: at }))

    expect(posts.map((p) => p.id)).toEqual(['post-b', 'post-c'])
    expect(dateOnly.posts).toEqual([])
  })

  it('each person is looked up once per request', async () => {
    const findById = vi.spyOn(deps.users, 'findById')
    for (const minute of [1, 2, 3]) {
      await seedPost(repos, world.searchThread.id, minute, {
        authorKind: 'person',
        authorAgentId: null,
        authorUserId: 'user-ana',
      })
    }

    const { posts } = await useCase.execute(input())

    expect(posts.map((p) => p.author)).toEqual(
      Array(3).fill({ kind: 'person', userId: 'user-ana', name: 'Ana' }),
    )
    expect(findById).toHaveBeenCalledTimes(1)
  })

  it('each post as the feed reads it: agent, person, system, target squad and approval', async () => {
    const agentPost = await seedPost(repos, world.searchThread.id, 1, {
      type: 'help_request',
      targetSquadId: 'content',
      text: '@Vera, alguém do Conteúdo monta a lista?',
    })
    const personPost = await seedPost(repos, world.searchThread.id, 2, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-ana',
      text: '@Vex, prioriza a instalação',
    })
    const systemPost = await seedPost(repos, world.searchThread.id, 3, {
      type: 'approval',
      authorKind: 'system',
      authorAgentId: null,
      approvalId: 'a-perm',
      text: 'Vex pediu para rodar pnpm add @orama/stemmers',
    })

    const { posts } = await useCase.execute(input())

    expect(posts).toStrictEqual([
      {
        id: agentPost.id,
        type: 'help_request',
        author: {
          kind: 'agent',
          agent: {
            id: 'vex',
            name: 'Vex',
            rank: 'specialist',
            iconFace: 7,
            iconScheme: 'b',
          },
        },
        text: '@Vera, alguém do Conteúdo monta a lista?',
        targetSquad: { id: 'content', name: 'Conteúdo' },
        approvalId: null,
        createdAt: '2026-11-29T12:01:00.000Z',
      },
      {
        id: personPost.id,
        type: 'message',
        author: { kind: 'person', userId: 'user-ana', name: 'Ana' },
        text: '@Vex, prioriza a instalação',
        targetSquad: null,
        approvalId: null,
        createdAt: '2026-11-29T12:02:00.000Z',
      },
      {
        id: systemPost.id,
        type: 'approval',
        author: { kind: 'system' },
        text: 'Vex pediu para rodar pnpm add @orama/stemmers',
        targetSquad: null,
        approvalId: 'a-perm',
        createdAt: '2026-11-29T12:03:00.000Z',
      },
    ])
  })

  it('the Capri, an agent who left, a person not found and a squad that is gone', async () => {
    await seedPost(repos, world.general.id, 1, { authorAgentId: 'capri' })
    await seedPost(repos, world.general.id, 2, { authorAgentId: null })
    await seedPost(repos, world.general.id, 3, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-sumiu',
    })
    await seedPost(repos, world.general.id, 4, {
      type: 'help_request',
      targetSquadId: 'squad-sumiu',
    })

    const { posts } = await useCase.execute(
      input({ threadId: world.general.id }),
    )

    expect(posts.map((p) => p.author)).toStrictEqual([
      {
        kind: 'agent',
        agent: {
          id: 'capri',
          name: 'Capri',
          rank: 'legend',
          iconFace: 9,
          iconScheme: 'a',
        },
      },
      { kind: 'agent', agent: null },
      { kind: 'person', userId: 'user-sumiu', name: 'Pessoa' },
      expect.objectContaining({ kind: 'agent' }),
    ])
    expect(posts[3]!.targetSquad).toBeNull()
  })

  it('a company without the Capri, and a person post with no author id', async () => {
    repos.data.agents.delete('capri')
    await seedPost(repos, world.general.id, 1, { authorAgentId: 'capri' })
    await seedPost(repos, world.general.id, 2, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: null,
    })

    const { posts } = await useCase.execute(
      input({ threadId: world.general.id }),
    )

    expect(posts.map((p) => p.author)).toStrictEqual([
      { kind: 'agent', agent: null },
      { kind: 'person', userId: null, name: 'Pessoa' },
    ])
  })

  it('a thread of another project, or unknown → 404', async () => {
    const other = await repos.feed.findOrCreateGeneral('acme', 'p2')
    const notFound = new AuthError('not_found', 'Thread não encontrada.')

    await expect(
      useCase.execute(input({ threadId: other.id })),
    ).rejects.toMatchObject(notFound)
    await expect(
      useCase.execute(input({ threadId: 'nada' })),
    ).rejects.toMatchObject(notFound)
  })

  it('member outside the project → 404', async () => {
    await expect(
      useCase.execute(input({ ability: abilityOf('member', ['p2']) })),
    ).rejects.toMatchObject(
      new AuthError('not_found', 'Projeto não encontrado.'),
    )
  })
})
