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
import { PLAN_NOW, planDeps } from '../../testing/plan-world.js'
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

  it('who is answering the people: waiting, queued or working with the last tool', async () => {
    const thread = world.searchThread.id
    const ask = await seedPost(repos, thread, 1, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-ana',
      text: '@Vex @Iara @Kim @Bia @Rui, como está?',
    })
    const again = await seedPost(repos, thread, 2, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-ana',
      text: '@Vex, e a busca?',
    })
    // pedido de ajuda de agente: não é pessoa esperando
    const help = await seedPost(repos, thread, 3, { type: 'help_request' })
    const mention = (postId: string, agentId: string, minute: number) => ({
      postId,
      threadId: thread,
      projectId: 'p1',
      agentId,
      createdAt: new Date(PLAN_NOW.getTime() + minute * 60_000),
    })
    await repos.feed.createMentions([
      mention(ask.id, 'vex', 1),
      mention(ask.id, 'iara', 1),
      mention(ask.id, 'kim', 1),
      mention(ask.id, 'bia', 1),
      mention(ask.id, 'quem-saiu', 1),
      mention(again.id, 'vex', 2),
      mention(help.id, 'vera', 3),
      // feita há mais de 24 h: esquecida, fora
      mention(ask.id, 'rui', -24 * 60 - 1),
    ])
    const reply = async (
      agentId: string,
      status: 'queued' | 'running' | 'completed',
    ) => {
      const run = await repos.runs.create({
        companyId: 'acme',
        projectId: 'p1',
        agentId,
        chatId: null,
        threadId: thread,
        taskRole: 'reply',
      })
      await repos.runs.update(run.id, { status })
      const ids = repos.data.feedMentions
        .filter((m) => m.agentId === agentId && m.postId === ask.id)
        .map((m) => m.id)
      await repos.feed.markMentionsDelivered(ids, run.id)
      return run.id
    }
    const vexRun = await reply('vex', 'running')
    await reply('iara', 'queued')
    await reply('kim', 'completed')
    await reply('quem-saiu', 'running')
    await repos.runEvents.insertIgnoringDuplicate({
      id: 'vex-tool',
      runId: vexRun,
      seq: 1,
      type: 'run.tool',
      payload: { summary: 'Lendo app/page.tsx' },
    })

    const { responding } = await useCase.execute(input())

    // a segunda menção ao Vex (ainda pendente) não repete: vale a execução rodando
    expect(responding).toStrictEqual([
      {
        agentId: 'vex',
        agentName: 'Vex',
        state: 'working',
        summary: 'Lendo app/page.tsx',
      },
      { agentId: 'iara', agentName: 'Iara', state: 'queued', summary: null },
      { agentId: 'bia', agentName: 'Bia', state: 'waiting', summary: null },
      {
        agentId: 'quem-saiu',
        agentName: 'Agente',
        state: 'working',
        summary: null,
      },
    ])
    const general = await useCase.execute(input({ threadId: world.general.id }))
    expect(general.responding).toEqual([])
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
