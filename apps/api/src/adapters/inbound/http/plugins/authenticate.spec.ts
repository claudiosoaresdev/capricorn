import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { AuthenticateAccessToken } from '@capricorn/auth'
import {
  createInMemoryAuthDeps,
  type InMemoryAuthDeps,
} from '@capricorn/auth/testing'

import { bearer, seedSession } from '../../../../testing/auth.js'
import { errorHandler } from '../error-handler.js'
import { authenticate } from './authenticate.js'

let app: FastifyInstance
let deps: InMemoryAuthDeps

beforeEach(async () => {
  deps = createInMemoryAuthDeps()
  app = Fastify({ logger: false })
  app.setErrorHandler(errorHandler)
  await app.register(authenticate, {
    authenticateAccessToken: new AuthenticateAccessToken(deps),
  })
  app.get('/private', async (request) => request.auth)
  app.get('/public', { config: { public: true } }, async (request) => ({
    auth: request.auth,
  }))
})

afterEach(async () => {
  await app.close()
})

describe('plugin authenticate', () => {
  it('sem Authorization → 401', async () => {
    const response = await app.inject({ method: 'GET', url: '/private' })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  it('Authorization sem Bearer → 401', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/private',
      headers: { authorization: 'Basic dXNlcjpzZW5oYQ==' },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  it('Bearer inválido → 401 invalid_token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/private',
      headers: bearer('lixo'),
    })
    expect(response.statusCode).toBe(401)
    expect(response.json()).toEqual({
      code: 'invalid_token',
      message: expect.not.stringMatching(/^invalid_token$/),
    })
  })

  it('sessão revogada → 401 session_revoked', async () => {
    const { sessionId, accessToken } = await seedSession(deps, {
      userId: 'user-1',
    })
    await deps.sessions.revoke(sessionId, 'logout', deps.clock.now())

    const response = await app.inject({
      method: 'GET',
      url: '/private',
      headers: bearer(accessToken),
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('session_revoked')
  })

  it('token válido põe request.auth', async () => {
    const { sessionId, accessToken } = await seedSession(deps, {
      userId: 'user-1',
    })

    const response = await app.inject({
      method: 'GET',
      url: '/private',
      headers: { authorization: `bearer  ${accessToken}` },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ userId: 'user-1', sessionId })
  })

  it('rota pública passa sem token', async () => {
    const response = await app.inject({ method: 'GET', url: '/public' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ auth: null })
  })
})
