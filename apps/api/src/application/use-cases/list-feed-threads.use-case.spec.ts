import { beforeEach, describe, expect, it } from 'vitest'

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
import { ListFeedThreads } from './list-feed-threads.use-case.js'

let repos: InMemoryAgentRepositories
let world: FeedWorld
let useCase: ListFeedThreads

const input = (
  overrides: Partial<Parameters<ListFeedThreads['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  ...overrides,
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  world = await seedFeedWorld(repos)
  useCase = new ListFeedThreads(
    planDeps(repos, { audit: new RecordingAuditLog() }),
  )
})

describe('ListFeedThreads', () => {
  it('Geral comes first and is created once', async () => {
    repos.data.feedThreads.delete(world.general.id)
    // a thread da tarefa tem a atividade mais recente; a Geral ainda vem antes
    await seedPost(repos, world.searchThread.id, 5)

    const first = await useCase.execute(input())
    const again = await useCase.execute(input())

    const generals = [...repos.data.feedThreads.values()].filter(
      (t) => t.generalOf === 'p1',
    )
    expect(generals).toHaveLength(1)
    expect(first.threads.map((t) => t.id)).toEqual([
      generals[0]!.id,
      world.searchThread.id,
    ])
    expect(again.threads.map((t) => t.id)).toEqual(
      first.threads.map((t) => t.id),
    )
    expect(first.threads[0]).toStrictEqual({
      id: generals[0]!.id,
      kind: 'general',
      task: null,
      postCount: 0,
      lastPost: null,
    })
  })

  it('task threads carry the task and the last post with its author, by latest activity', async () => {
    const guidesThread = await repos.feed.createTaskThread(
      'acme',
      'p1',
      world.guides.id,
    )
    await seedPost(repos, world.searchThread.id, 1)
    await seedPost(repos, world.searchThread.id, 2, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-ana',
      text: '@Vex, prioriza a instalação',
    })
    await seedPost(repos, guidesThread.id, 3, {
      type: 'system',
      authorKind: 'system',
      authorAgentId: null,
      text: 'Plano Central de ajuda começou · 3 threads abertas',
    })
    await seedPost(repos, world.general.id, 0, { text: 'na Geral' })

    const { threads } = await useCase.execute(input())

    expect(threads).toStrictEqual([
      {
        id: world.general.id,
        kind: 'general',
        task: null,
        postCount: 1,
        lastPost: {
          by: 'Vex',
          text: 'na Geral',
          at: '2026-11-29T12:00:00.000Z',
        },
      },
      {
        id: guidesThread.id,
        kind: 'task',
        task: {
          n: 2,
          title: 'Guias',
          status: 'done',
          planTitle: 'Central de ajuda',
        },
        postCount: 1,
        lastPost: {
          by: 'Sistema',
          text: 'Plano Central de ajuda começou · 3 threads abertas',
          at: '2026-11-29T12:03:00.000Z',
        },
      },
      {
        id: world.searchThread.id,
        kind: 'task',
        task: {
          n: 1,
          title: 'Busca em português',
          status: 'distributing',
          planTitle: 'Central de ajuda',
        },
        postCount: 2,
        lastPost: {
          by: 'Ana',
          text: '@Vex, prioriza a instalação',
          at: '2026-11-29T12:02:00.000Z',
        },
      },
    ])
  })

  it('an author who is gone keeps a generic name', async () => {
    await seedPost(repos, world.general.id, 1, { authorAgentId: null })
    await seedPost(repos, world.searchThread.id, 2, {
      authorKind: 'person',
      authorAgentId: null,
      authorUserId: 'user-sumiu',
    })

    const { threads } = await useCase.execute(input())

    expect(threads.map((t) => t.lastPost?.by)).toEqual(['Agente', 'Pessoa'])
  })

  it('a thread whose task is gone shows without the task', async () => {
    repos.data.tasks.delete(world.search.id)

    const { threads } = await useCase.execute(input())

    expect(threads[1]).toMatchObject({
      id: world.searchThread.id,
      kind: 'task',
      task: null,
    })
  })

  it('member outside the project → 404', async () => {
    await expect(
      useCase.execute(input({ ability: abilityOf('member', ['p2']) })),
    ).rejects.toMatchObject(
      new AuthError('not_found', 'Projeto não encontrado.'),
    )
    await expect(
      useCase.execute(input({ companyId: 'beta' })),
    ).rejects.toBeInstanceOf(AuthError)
  })
})
