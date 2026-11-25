import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthenticateAccessToken } from '@capricorn/auth'
import {
  createInMemoryAuthDeps,
  type InMemoryAuthDeps,
} from '@capricorn/auth/testing'

import { bearer, seedSession, seedUser } from '../../../../testing/auth.js'
import { errorHandler } from '../error-handler.js'
import { agentAccess } from './agent-access.js'
import { authenticate } from './authenticate.js'

const DENIED = {
  code: 'forbidden',
  message: 'Você não tem acesso aos agentes.',
}

let app: FastifyInstance
let deps: InMemoryAuthDeps

async function setup(allowedEmails: readonly string[]) {
  deps = createInMemoryAuthDeps()
  app = Fastify({ logger: false })
  app.setErrorHandler(errorHandler)
  await app.register(authenticate, {
    authenticateAccessToken: new AuthenticateAccessToken(deps),
  })
  await app.register(agentAccess, { users: deps.users, allowedEmails })

  app.post('/tasks', async () => ({ ok: true }))
  app.post('/tasks/:id/approval', async () => ({ ok: true }))
  app.post('/messages', async () => ({ ok: true }))
  app.get('/tasks-report', async () => ({ ok: true }))
  app.get('/outside', async () => ({ ok: true }))
}

async function login(email: string, verified = true) {
  const userId = await seedUser(deps, { email, verified })
  const { accessToken } = await seedSession(deps, { userId })
  return bearer(accessToken)
}

afterEach(async () => {
  await app.close()
})

const AGENT_ROUTES = [
  ['POST', '/tasks'],
  ['POST', '/tasks/t1/approval'],
  ['POST', '/messages'],
] as const

describe('plugin agentAccess', () => {
  it.each(AGENT_ROUTES)(
    'e-mail liberado e confirmado passa em %s %s',
    async (method, url) => {
      await setup(['ana@exemplo.com'])
      // e-mail guardado com outra caixa: a comparação normaliza
      const headers = await login(' Ana@Exemplo.com ')
      const response = await app.inject({ method, url, headers })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({ ok: true })
    },
  )

  it.each(AGENT_ROUTES)(
    'e-mail fora da lista → 403 em %s %s',
    async (method, url) => {
      await setup(['ana@exemplo.com'])
      const headers = await login('bia@exemplo.com')
      const response = await app.inject({ method, url, headers })
      expect(response.statusCode).toBe(403)
      expect(response.json()).toEqual(DENIED)
    },
  )

  it.each(AGENT_ROUTES)(
    'e-mail liberado sem confirmação → 403 em %s %s',
    async (method, url) => {
      await setup(['ana@exemplo.com'])
      const headers = await login('ana@exemplo.com', false)
      const response = await app.inject({ method, url, headers })
      expect(response.statusCode).toBe(403)
      expect(response.json()).toEqual(DENIED)
    },
  )

  it.each(AGENT_ROUTES)(
    'lista vazia → ninguém usa %s %s',
    async (method, url) => {
      await setup([])
      const headers = await login('ana@exemplo.com')
      const response = await app.inject({ method, url, headers })
      expect(response.statusCode).toBe(403)
      expect(response.json()).toEqual(DENIED)
    },
  )

  it('usuário que não existe mais → 403', async () => {
    await setup(['ana@exemplo.com'])
    const { accessToken } = await seedSession(deps, { userId: 'sumiu' })
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
      headers: bearer(accessToken),
    })
    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual(DENIED)
  })

  it('sem token responde 401 antes de olhar o usuário', async () => {
    await setup(['ana@exemplo.com'])
    const lookup = vi.spyOn(deps.users, 'findById')
    const response = await app.inject({ method: 'POST', url: '/tasks' })
    expect(response.statusCode).toBe(401)
    expect(lookup).not.toHaveBeenCalled()
  })

  it('não guarda nada entre requisições: lê o usuário a cada uma', async () => {
    await setup(['ana@exemplo.com'])
    const headers = await login('ana@exemplo.com')
    const lookup = vi.spyOn(deps.users, 'findById')
    await app.inject({ method: 'POST', url: '/messages', headers })
    await app.inject({ method: 'POST', url: '/messages', headers })
    expect(lookup).toHaveBeenCalledTimes(2)
  })

  it('fora de /tasks e /messages não restringe nem consulta o usuário', async () => {
    await setup([])
    const headers = await login('bia@exemplo.com')
    const lookup = vi.spyOn(deps.users, 'findById')
    const outside = await app.inject({
      method: 'GET',
      url: '/outside',
      headers,
    })
    const lookalike = await app.inject({
      method: 'GET',
      url: '/tasks-report',
      headers,
    })
    const missing = await app.inject({ method: 'GET', url: '/nada', headers })
    expect(outside.statusCode).toBe(200)
    expect(lookalike.statusCode).toBe(200)
    expect(missing.statusCode).toBe(404)
    expect(lookup).not.toHaveBeenCalled()
  })

  it.each(['/messages', '/tasks'])(
    'recusa registrar rota pública em %s (escaparia da checagem)',
    async (url) => {
      await setup([])
      expect(() =>
        app.get(`${url}/x`, { config: { public: true } }, async () => ({})),
      ).toThrow(`Rota ${url}/x: rotas dos agentes não podem ser públicas.`)
    },
  )

  it('rota pública fora dos agentes continua aceita', async () => {
    await setup([])
    app.get('/aberta', { config: { public: true } }, async () => ({ ok: true }))
    const response = await app.inject({ method: 'GET', url: '/aberta' })
    expect(response.statusCode).toBe(200)
  })
})
