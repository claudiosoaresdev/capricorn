import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import {
  type FeedWorld,
  seedFeedWorld,
  seedPost,
} from '../../../../testing/feed-world.js'

let t: TestApp
let world: FeedWorld

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme com `role`, o feed do `p1` semeado; devolve o token. */
async function ana(role: Role, projectIds: string[] = []) {
  t = await buildTestApp()
  world = await seedFeedWorld(t.agents)
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  return (await seedSession(t.deps, { userId })).accessToken
}

const base = (projectId = 'p1') => `/companies/acme/projects/${projectId}/feed`

describe('feed routes', () => {
  it('person mentions @Vex → post, mention and later a reply run', async () => {
    const token = await ana('member', ['p1'])

    const posted = await t.call({
      method: 'POST',
      url: `${base()}/threads/${world.searchThread.id}/posts`,
      token,
      payload: { text: '  @Vex, prioriza os termos de instalação  ' },
    })

    expect(posted.statusCode).toBe(201)
    expect(posted.json()).toStrictEqual({
      post: {
        id: expect.any(String),
        type: 'message',
        author: { kind: 'person', userId: expect.any(String), name: 'Ana' },
        text: '@Vex, prioriza os termos de instalação',
        targetSquad: null,
        approvalId: null,
        createdAt: expect.any(String),
      },
      mentioned: [{ agentId: 'vex', name: 'Vex' }],
    })
    expect(t.agents.data.feedMentions).toHaveLength(1)
    const responding = async () =>
      (
        await t.call({
          method: 'GET',
          url: `${base()}/threads/${world.searchThread.id}/posts`,
          token,
        })
      ).json().responding
    expect(await responding()).toStrictEqual([
      { agentId: 'vex', agentName: 'Vex', state: 'waiting', summary: null },
    ])

    // a rodada do varredor leva a menção ao Vex numa execução de resposta
    await t.container.agents.dispatchMentions.execute()
    expect(await responding()).toStrictEqual([
      { agentId: 'vex', agentName: 'Vex', state: 'queued', summary: null },
    ])
    const [reply] = [...t.agents.data.runs.values()]
    expect(reply).toMatchObject({
      agentId: 'vex',
      taskRole: 'reply',
      threadId: world.searchThread.id,
    })
    Object.assign(reply!, { status: 'completed', resultText: 'Priorizei.' })
    await t.container.agents.dispatchMentions.execute()

    const listed = await t.call({
      method: 'GET',
      url: `${base()}/threads/${world.searchThread.id}/posts`,
      token,
    })
    expect(listed.statusCode).toBe(200)
    expect(
      listed
        .json()
        .posts.map((p: { author: { kind: string }; text: string }) => [
          p.author.kind,
          p.text,
        ]),
    ).toEqual([
      ['person', '@Vex, prioriza os termos de instalação'],
      ['agent', 'Priorizei.'],
    ])
    // respondeu: ninguém mais respondendo
    expect(listed.json().responding).toEqual([])
  })

  it('GET threads: Geral first, then the task threads', async () => {
    const token = await ana('owner')
    await seedPost(t.agents, world.searchThread.id, 1)

    const response = await t.call({
      method: 'GET',
      url: `${base()}/threads`,
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toStrictEqual({
      threads: [
        {
          id: world.general.id,
          kind: 'general',
          task: null,
          postCount: 0,
          lastPost: null,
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
          postCount: 1,
          lastPost: {
            by: 'Vex',
            text: 'post 1',
            at: '2026-11-29T12:01:00.000Z',
          },
        },
      ],
    })
  })

  it('GET posts after a timestamp (and id); an invalid date → 422', async () => {
    const token = await ana('owner')
    for (const minute of [1, 2, 3]) {
      await seedPost(t.agents, world.general.id, minute)
    }
    const url = `${base()}/threads/${world.general.id}/posts`

    const after = await t.call({
      method: 'GET',
      url: `${url}?after=2026-11-29T12:01:00.000Z`,
      token,
    })
    const invalid = await t.call({
      method: 'GET',
      url: `${url}?after=ontem`,
      token,
    })

    expect(after.json().posts.map((p: { text: string }) => p.text)).toEqual([
      'post 2',
      'post 3',
    ])
    // cursor (data, id): o post do mesmo milissegundo depois do id entra
    const twin = await seedPost(t.agents, world.general.id, 3, {
      id: 'zz-twin',
      text: 'gêmeo',
    })
    const third = after.json().posts[1]
    const cursor = await t.call({
      method: 'GET',
      url: `${url}?after=${third.createdAt}&afterId=${third.id}`,
      token,
    })
    expect(cursor.json().posts.map((p: { id: string }) => p.id)).toEqual([
      twin.id,
    ])
    expect(invalid.statusCode).toBe(422)
    expect(invalid.json()).toMatchObject({ code: 'invalid_request' })
  })

  it('GET mentionables: the Capri and the agents with a task in the project', async () => {
    const token = await ana('owner')

    const response = await t.call({
      method: 'GET',
      url: `${base()}/mentionables`,
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().agents[0]).toStrictEqual({
      agentId: 'capri',
      name: 'Capri',
      squadName: null,
      status: 'idle',
    })
    expect(response.json().agents.map((a: { name: string }) => a.name)).toEqual(
      ['Capri', 'Bia', 'Iara', 'Kim', 'Vex'],
    )
  })

  it('POST validates the text', async () => {
    const token = await ana('owner')
    const url = `${base()}/threads/${world.general.id}/posts`

    const blank = await t.call({
      method: 'POST',
      url,
      token,
      payload: { text: '   ' },
    })
    const long = await t.call({
      method: 'POST',
      url,
      token,
      payload: { text: 'a'.repeat(4001) },
    })

    expect(blank.statusCode).toBe(422)
    expect(blank.json().issues).toEqual([
      { path: 'text', message: 'Escreva a mensagem.' },
    ])
    expect(long.statusCode).toBe(422)
    expect(long.json().issues).toEqual([
      { path: 'text', message: 'Use até 4000 caracteres.' },
    ])
    expect(t.agents.data.feedPosts).toEqual([])
  })

  it('member outside the project → 404', async () => {
    const token = await ana('member', ['p2'])
    const notFound = { code: 'not_found', message: 'Projeto não encontrado.' }

    for (const [method, url] of [
      ['GET', `${base()}/threads`],
      ['GET', `${base()}/threads/${world.general.id}/posts`],
      ['GET', `${base()}/mentionables`],
    ] as const) {
      const response = await t.call({ method, url, token })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toEqual(notFound)
    }
    const posted = await t.call({
      method: 'POST',
      url: `${base()}/threads/${world.general.id}/posts`,
      token,
      payload: { text: '@Vex oi' },
    })
    expect(posted.statusCode).toBe(404)
    expect(t.agents.data.feedPosts).toEqual([])
  })

  it('a thread of another project → 404', async () => {
    const token = await ana('owner')
    const other = await t.agents.feed.findOrCreateGeneral('acme', 'p2')

    const response = await t.call({
      method: 'GET',
      url: `${base()}/threads/${other.id}/posts`,
      token,
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      code: 'not_found',
      message: 'Thread não encontrada.',
    })
  })
})
