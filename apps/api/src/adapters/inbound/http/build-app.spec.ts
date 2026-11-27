import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createInMemoryAuthDeps } from '@capricorn/auth/testing'
import { loadApiConfig as loadConfig } from '@capricorn/env/api'

import { createContainer } from '../../../config/container.js'
import { buildTestApp } from '../../../testing/app.js'
import { bearer, seedSession, seedUser } from '../../../testing/auth.js'
import { testEnv } from '../../../testing/env.js'
import { buildApp } from './build-app.js'

let app: FastifyInstance
let headers: { authorization: string }

/** App com Ana (dona da empresa `acme`) e o token dela em `headers`. */
async function setup(env: Record<string, string> = {}) {
  const t = await buildTestApp(env)
  app = t.app
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role: 'owner',
    projectIds: [],
  })
  const { accessToken } = await seedSession(t.deps, { userId })
  headers = bearer(accessToken)
  return t
}

afterEach(async () => {
  await app.close()
})

describe('API HTTP', () => {
  it('GET /health responde ok', async () => {
    await setup()
    const response = await app.inject({ method: 'GET', url: '/health' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  })

  it('GET /health e a documentação não exigem token', async () => {
    await setup()
    const health = await app.inject({ method: 'GET', url: '/health' })
    const docs = await app.inject({ method: 'GET', url: '/docs/json' })
    expect(health.statusCode).toBe(200)
    expect(docs.statusCode).toBe(200)
  })

  it('CORS: o web chama direto com Bearer (PATCH/DELETE inclusive) e lê o Retry-After', async () => {
    await setup()
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/companies/c1/memberships/m1',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'authorization,content-type',
      },
    })
    expect(preflight.statusCode).toBe(204)
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    )
    expect(preflight.headers['access-control-allow-methods']).toContain('PATCH')
    expect(preflight.headers['access-control-allow-methods']).toContain(
      'DELETE',
    )
    expect(preflight.headers['access-control-allow-headers']).toContain(
      'Authorization',
    )
    expect(preflight.headers['access-control-allow-credentials']).toBe('true')

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:3000' },
    })
    expect(response.headers['access-control-expose-headers']).toBe(
      'Retry-After',
    )
  })

  it('CORS: outra origem não recebe Access-Control-Allow-Origin', async () => {
    await setup()
    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.test' },
    })
    expect(response.headers['access-control-allow-origin']).toBeUndefined()
  })

  it.each([
    ['POST', '/messages'],
    ['POST', '/tasks'],
    ['POST', '/tasks/t1/approval'],
  ] as const)(
    '%s %s não existe mais: a API não executa código',
    async (method, url) => {
      await setup()
      const response = await app.inject({ method, url, headers, payload: {} })
      expect(response.statusCode).toBe(404)
    },
  )

  it('o gateway dos runners é WebSocket: GET comum não abre conexão', async () => {
    await setup()
    const response = await app.inject({
      method: 'GET',
      url: '/runners/connect',
      headers,
    })
    expect(response.statusCode).toBe(404)
  })

  it('fechar o app fecha o container (conexões do banco)', async () => {
    const config = loadConfig(
      testEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
    )
    const authDeps = createInMemoryAuthDeps()
    const container = await createContainer(config, { authDeps })
    const close = vi.fn(async () => {})
    app = await buildApp({ config, container: { ...container, close } })
    await app.close()
    expect(close).toHaveBeenCalledOnce()
  })

  it('rota inexistente continua 404', async () => {
    await setup()
    const response = await app.inject({ method: 'GET', url: '/nada' })
    expect(response.statusCode).toBe(404)
  })

  it.each([
    ['false', '127.0.0.1'],
    ['true', '203.0.113.9'],
    // o inject chega de 127.0.0.1: só confia no cabeçalho se esse endereço está na lista
    ['127.0.0.1', '203.0.113.9'],
    ['10.0.0.0/8, 127.0.0.0/8', '203.0.113.9'],
    ['10.0.0.5', '127.0.0.1'],
  ])('TRUST_PROXY=%s → request.ip %s', async (trustProxy, ip) => {
    await setup({ TRUST_PROXY: trustProxy })
    app.get('/ip', async (request) => ({ ip: request.ip }))
    const response = await app.inject({
      method: 'GET',
      url: '/ip',
      headers: { 'x-forwarded-for': '203.0.113.9' },
    })
    expect(response.json()).toEqual({ ip })
  })

  it('expõe a documentação OpenAPI', async () => {
    await setup()
    const response = await app.inject({ method: 'GET', url: '/docs/json' })
    expect(response.statusCode).toBe(200)
    expect(response.json().paths).toHaveProperty(
      '/companies/{companyId}/projects',
    )
    expect(response.json().paths).not.toHaveProperty('/messages')
    expect(response.json().paths).not.toHaveProperty('/runners/connect')
    expect(response.json().paths).toHaveProperty('/auth/login')
    expect(response.json().paths).toHaveProperty(
      '/companies/{companyId}/invites',
    )
    expect(response.json().paths).toHaveProperty('/invites/accept')
    expect(response.json().components.securitySchemes).toHaveProperty(
      'bearerAuth',
    )
  })

  it('limite global devolve 429 em pt-BR com Retry-After', async () => {
    await setup()
    let last = await app.inject({ method: 'GET', url: '/health' })
    for (let index = 0; index < 100; index += 1) {
      last = await app.inject({ method: 'GET', url: '/health' })
    }
    expect(last.statusCode).toBe(429)
    expect(last.headers['retry-after']).toBeDefined()
    expect(last.json()).toEqual({
      code: 'rate_limited',
      message: 'Muitas tentativas. Espere um pouco e tente de novo.',
    })
  })

  it('envia headers de segurança (helmet)', async () => {
    await setup()
    const response = await app.inject({ method: 'GET', url: '/health' })
    expect(response.headers['x-content-type-options']).toBe('nosniff')
  })

  it('POST /projects valida o corpo', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/companies/acme/projects',
      headers,
      payload: { name: '' },
    })
    expect(response.statusCode).toBe(422)
  })

  it('mensagens de validação sem texto próprio saem em pt-BR', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/companies/acme/invites',
      headers,
      payload: { email: 'bia@exemplo.com', role: 'member', projectIds: 42 },
    })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues).toEqual([
      {
        path: 'projectIds',
        message: 'Entrada inválida: esperava um vetor, recebeu um número',
      },
    ])
  })
})
