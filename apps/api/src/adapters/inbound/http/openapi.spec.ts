import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { buildTestApp } from '../../../testing/app.js'
import { errorStatusesFor } from './openapi.js'

let app: FastifyInstance

afterEach(async () => {
  await app.close()
})

type Operation = {
  tags?: string[]
  security?: unknown[]
  responses: Record<string, { description?: string }>
}
type Document = {
  info: { title: string }
  tags: { name: string }[]
  components: { securitySchemes: Record<string, { scheme: string }> }
  paths: Record<string, Record<string, Operation>>
}

async function openapi(env: Record<string, string> = {}) {
  app = (await buildTestApp(env)).app
  return app.inject({ method: 'GET', url: '/docs/json' })
}

describe('OpenAPI (/docs)', () => {
  it('documenta bearer, tags por módulo e as respostas de cada rota', async () => {
    const response = await openapi()
    expect(response.statusCode).toBe(200)
    const doc = response.json<Document>()

    expect(doc.info.title).toBe('Capricorn API')
    expect(doc.components.securitySchemes.bearerAuth?.scheme).toBe('bearer')
    expect(doc.tags.map((tag) => tag.name)).toEqual([
      'auth',
      'companies',
      'projects',
      'chat',
      'agents',
      'invites',
      'health',
    ])

    const login = doc.paths['/auth/login']!.post!
    expect(login.tags).toEqual(['auth'])
    expect(login.security).toBeUndefined()
    expect(Object.keys(login.responses).sort()).toEqual([
      '200',
      '422',
      '429',
      '500',
    ])

    const signup = doc.paths['/auth/signup']!.post!
    expect(Object.keys(signup.responses)).toContain('202')

    const removeMember =
      doc.paths['/companies/{companyId}/memberships/{membershipId}']!.delete!
    expect(removeMember.security).toEqual([{ bearerAuth: [] }])
    expect(Object.keys(removeMember.responses).sort()).toEqual([
      '204',
      '401',
      '403',
      '404',
      '422',
      '429',
      '500',
    ])
  })

  it('documenta as rotas do chat com o agente (mensagens, SSE e cancelamento)', async () => {
    const doc = (await openapi()).json<Document>()
    const chat = '/companies/{companyId}/projects/{projectId}/agents/{agentId}'

    const send = doc.paths[`${chat}/messages`]!.post!
    expect(send.tags).toEqual(['chat'])
    expect(send.security).toEqual([{ bearerAuth: [] }])
    expect(Object.keys(send.responses).sort()).toEqual([
      '202',
      '401',
      '403',
      '404',
      '409',
      '422',
      '429',
      '500',
    ])
    const list = doc.paths[`${chat}/messages`]!.get!.responses['200'] as {
      content: Record<
        string,
        { schema: { properties: Record<string, { nullable?: boolean }> } }
      >
    }
    // projeto sem computador: `runner` vem `null`
    expect(
      list.content['application/json']!.schema.properties.runner!.nullable,
    ).toBe(true)
    const events = doc.paths[`${chat}/runs/{runId}/events`]!.get!
    expect(events.tags).toEqual(['chat'])
    expect(Object.keys(events.responses)).toContain('200')
    const cancel = doc.paths[`${chat}/runs/{runId}/cancel`]!.post!
    expect(Object.keys(cancel.responses)).toContain('202')
  })

  it('documenta as rotas de contratação de agentes', async () => {
    const doc = (await openapi()).json<Document>()
    const base = '/companies/{companyId}'

    for (const [path, method] of [
      ['roles', 'get'],
      ['roles', 'post'],
      ['hires/draw', 'post'],
      ['teams', 'get'],
      ['teams', 'post'],
      ['squads', 'post'],
      ['squads/{squadId}/leader', 'put'],
      ['agents', 'post'],
    ] as const) {
      const operation = doc.paths[`${base}/${path}`]![method]!
      expect(operation.tags).toEqual(['agents'])
      expect(operation.security).toEqual([{ bearerAuth: [] }])
      expect(Object.keys(operation.responses)).toContain('403')
    }
    const hire = doc.paths[`${base}/agents`]!.post!
    expect(Object.keys(hire.responses).sort()).toEqual([
      '201',
      '401',
      '403',
      '404',
      '409',
      '422',
      '429',
      '500',
    ])
  })

  it('a UI abre em /docs', async () => {
    await openapi()
    const ui = await app.inject({ method: 'GET', url: '/docs/' })
    expect(ui.statusCode).toBe(200)
    expect(ui.headers['content-type']).toContain('text/html')
  })

  it('API_DOCS=false desliga /docs e /docs/json', async () => {
    const response = await openapi({ API_DOCS: 'false' })
    expect(response.statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: '/docs' })).statusCode).toBe(
      404,
    )
  })
})

describe('errorStatusesFor', () => {
  it('sem schema: só o limite global e o 500', () => {
    expect(errorStatusesFor('/health', undefined)).toEqual([429, 500])
  })

  it('rotas da empresa podem recusar (403)', () => {
    expect(
      errorStatusesFor('/companies/:companyId/projects', {
        security: [{ bearerAuth: [] }],
        params: {},
        body: {},
      }),
    ).toEqual([401, 403, 404, 422, 429, 500])
  })

  it('rotas fora da empresa não respondem 403', () => {
    expect(
      errorStatusesFor('/tasks', { security: [{ bearerAuth: [] }] }),
    ).toEqual([401, 429, 500])
  })
})
