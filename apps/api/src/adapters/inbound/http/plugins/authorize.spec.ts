import { subject } from '@casl/ability'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthenticateAccessToken, AuthError } from '@capricorn/auth'
import {
  createInMemoryAuthDeps,
  type InMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '@capricorn/auth/testing'
import type { Role } from '@capricorn/authz'

import { bearer, seedSession } from '../../../../testing/auth.js'
import { errorHandler } from '../error-handler.js'
import { authenticate } from './authenticate.js'
import { authorize } from './authorize.js'

let app: FastifyInstance
let deps: InMemoryAuthDeps
let companyId: string

function forbidden(): never {
  throw new AuthError('forbidden', 'Você não tem permissão para isso.')
}

beforeEach(async () => {
  deps = createInMemoryAuthDeps()
  companyId = await seedCompany(deps)
  app = Fastify({ logger: false })
  app.setErrorHandler(errorHandler)
  await app.register(authenticate, {
    authenticateAccessToken: new AuthenticateAccessToken(deps),
  })
  await app.register(authorize, { memberships: deps.memberships })

  // Rotas só de teste: as rotas reais da empresa entram na Task 14.
  app.get('/companies/:companyId/memberships', async (request) => {
    if (!request.ability.can('read', 'Membership')) forbidden()
    return { person: request.person }
  })
  app.patch('/companies/:companyId/memberships/:id', async (request, reply) => {
    if (!request.ability.can('update', 'Membership')) forbidden()
    return reply.code(204).send()
  })
  app.get<{ Params: { projectId: string } }>(
    '/companies/:companyId/projects/:projectId',
    async (request) => {
      const project = subject('Project', { id: request.params.projectId })
      if (!request.ability.can('read', project)) forbidden()
      return { id: request.params.projectId }
    },
  )
  app.get(
    '/companies/:companyId/public',
    { config: { public: true } },
    async (request) => ({ person: request.person }),
  )
  app.get('/outside', async (request) => ({
    person: request.person,
    ability: request.ability,
  }))
})

afterEach(async () => {
  await app.close()
})

async function login(role: Role, projectIds: string[] = []) {
  const { user } = await seedPerson(deps, {
    companyId,
    name: 'Bia',
    role,
    projectIds,
  })
  const { accessToken } = await seedSession(deps, { userId: user.id })
  return { user, headers: bearer(accessToken) }
}

describe('plugin authorize', () => {
  it('membro lê GET /companies/:id/memberships (200) e não altera (PATCH → 403)', async () => {
    const { user, headers } = await login('member', ['p1'])

    const read = await app.inject({
      method: 'GET',
      url: `/companies/${companyId}/memberships`,
      headers,
    })
    expect(read.statusCode).toBe(200)
    expect(read.json().person).toEqual({
      kind: 'person',
      userId: user.id,
      companyId,
      role: 'member',
      projectIds: ['p1'],
    })

    const change = await app.inject({
      method: 'PATCH',
      url: `/companies/${companyId}/memberships/m1`,
      headers,
    })
    expect(change.statusCode).toBe(403)
    expect(change.json().code).toBe('forbidden')
  })

  it('dono altera vínculos', async () => {
    const { headers } = await login('owner')
    const response = await app.inject({
      method: 'PATCH',
      url: `/companies/${companyId}/memberships/m1`,
      headers,
    })
    expect(response.statusCode).toBe(204)
  })

  it('empresa sem vínculo → 404', async () => {
    const { headers } = await login('owner')
    const response = await app.inject({
      method: 'GET',
      url: '/companies/outra-empresa/memberships',
      headers,
    })
    expect(response.statusCode).toBe(404)
    expect(response.json().code).toBe('not_found')
  })

  it('membro em projeto alheio → 403 forbidden', async () => {
    const { headers } = await login('member', ['p1'])

    const own = await app.inject({
      method: 'GET',
      url: `/companies/${companyId}/projects/p1`,
      headers,
    })
    expect(own.statusCode).toBe(200)

    const other = await app.inject({
      method: 'GET',
      url: `/companies/${companyId}/projects/p2`,
      headers,
    })
    expect(other.statusCode).toBe(403)
    expect(other.json().code).toBe('forbidden')
  })

  it('sem token, a rota da empresa responde 401 antes de olhar o vínculo', async () => {
    const lookup = vi.spyOn(deps.memberships, 'findByUserAndCompany')
    const response = await app.inject({
      method: 'GET',
      url: `/companies/${companyId}/memberships`,
    })
    expect(response.statusCode).toBe(401)
    expect(lookup).not.toHaveBeenCalled()
  })

  it('rota pública da empresa não exige token nem vínculo', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/companies/${companyId}/public`,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ person: null })
  })

  it('recusa rota de empresa com outro nome de parâmetro', async () => {
    const other = Fastify({ logger: false })
    await other.register(authenticate, {
      authenticateAccessToken: new AuthenticateAccessToken(deps),
    })
    await other.register(authorize, { memberships: deps.memberships })
    expect(() =>
      other.get('/companies/:id/memberships', async () => ({})),
    ).toThrow(/:companyId/)
    expect(() => other.get('/companies', async () => ({}))).not.toThrow()
    await other.close()
  })

  it('rota inexistente continua 404', async () => {
    const { headers } = await login('owner')
    const response = await app.inject({ method: 'GET', url: '/nada', headers })
    expect(response.statusCode).toBe(404)
  })

  it('fora de /companies/:companyId não carrega vínculo', async () => {
    const { headers } = await login('owner')
    const lookup = vi.spyOn(deps.memberships, 'findByUserAndCompany')
    const response = await app.inject({
      method: 'GET',
      url: '/outside',
      headers,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ person: null, ability: null })
    expect(lookup).not.toHaveBeenCalled()
  })
})
