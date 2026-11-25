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

const AGENT_EMAIL = 'ana@exemplo.com'

/** App com Ana liberada nos agentes (e-mail na lista e confirmado) e o token dela em `headers`. */
async function setup(
  env: Record<string, string> = {},
  user: { email?: string; verified?: boolean } = {},
) {
  const t = await buildTestApp({ AGENT_ALLOWED_EMAILS: AGENT_EMAIL, ...env })
  app = t.app
  const userId = await seedUser(t.deps, {
    email: user.email ?? AGENT_EMAIL,
    verified: user.verified ?? true,
  })
  const { accessToken } = await seedSession(t.deps, { userId })
  headers = bearer(accessToken)
  return { executor: t.executor, brain: t.brain }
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
    expect(
      preflight.headers['access-control-allow-credentials'],
    ).toBeUndefined()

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
  ] as const)('%s %s sem token → 401', async (method, url) => {
    await setup()
    const response = await app.inject({ method, url, payload: {} })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  describe('acesso aos agentes', () => {
    const denied = {
      code: 'forbidden',
      message: 'Você não tem acesso aos agentes.',
    }
    const routes = [
      ['/messages', { text: 'oi' }],
      ['/tasks', { prompt: 'altere', allowedTools: ['Bash'] }],
      ['/tasks/t1/approval', { approved: true }],
    ] as const

    it.each(routes)(
      'e-mail fora da lista → 403 em %s',
      async (url, payload) => {
        const { executor } = await setup({}, { email: 'bia@exemplo.com' })
        const response = await app.inject({
          method: 'POST',
          url,
          headers,
          payload,
        })
        expect(response.statusCode).toBe(403)
        expect(response.json()).toEqual(denied)
        expect(executor.calls).toHaveLength(0)
      },
    )

    it.each(routes)(
      'e-mail liberado sem confirmação → 403 em %s',
      async (url, payload) => {
        await setup({}, { verified: false })
        const response = await app.inject({
          method: 'POST',
          url,
          headers,
          payload,
        })
        expect(response.statusCode).toBe(403)
        expect(response.json()).toEqual(denied)
      },
    )

    it.each(routes)(
      'sem AGENT_ALLOWED_EMAILS ninguém entra em %s',
      async (url, payload) => {
        await setup({ AGENT_ALLOWED_EMAILS: '' })
        const response = await app.inject({
          method: 'POST',
          url,
          headers,
          payload,
        })
        expect(response.statusCode).toBe(403)
        expect(response.json()).toEqual(denied)
      },
    )

    it('a lista compara o e-mail sem diferenciar caixa nem espaços', async () => {
      await setup({ AGENT_ALLOWED_EMAILS: ' ANA@Exemplo.com ,outra@x.com' })
      const response = await app.inject({
        method: 'POST',
        url: '/messages',
        headers,
        payload: { text: 'oi' },
      })
      expect(response.statusCode).toBe(200)
    })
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
    expect(response.json().paths).toHaveProperty('/messages')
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

  it('POST /messages devolve a resposta do agente', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: 'oi' },
    })
    expect(response.json()).toEqual({ reply: 'eco: oi' })
  })

  it('POST /messages valida o corpo', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: '' },
    })
    expect(response.statusCode).toBe(422)
  })

  it('mensagens de validação sem texto próprio saem em pt-BR', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: 42 },
    })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues).toEqual([
      {
        path: 'text',
        message: 'Entrada inválida: esperava um texto, recebeu um número',
      },
    ])
  })

  it('POST /messages devolve 500 quando o cérebro quebra', async () => {
    const { brain } = await setup()
    brain.error = new Error('cérebro fora do ar')
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: 'oi' },
    })
    expect(response.statusCode).toBe(500)
  })

  it('POST /tasks executa leitura na hora', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers,
      payload: { prompt: 'resuma', allowedTools: ['Read'] },
    })
    expect(response.statusCode).toBe(202)
    expect(response.json()).toMatchObject({
      status: 'completed',
      output: 'feito',
    })
  })

  it('POST /tasks sem ferramentas usa lista vazia', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers,
      payload: { prompt: 'só conversa' },
    })
    expect(response.json().status).toBe('completed')
  })

  it('fluxo de aprovação: pendente → aprovada', async () => {
    const { executor } = await setup()
    const created = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers,
      payload: { prompt: 'altere', allowedTools: ['Edit'] },
    })
    expect(created.json().status).toBe('pending_approval')
    expect(executor.calls).toHaveLength(0)

    const approved = await app.inject({
      method: 'POST',
      url: `/tasks/${created.json().id}/approval`,
      headers,
      payload: { approved: true },
    })
    expect(approved.statusCode).toBe(200)
    expect(approved.json().status).toBe('completed')
  })

  it('aprovar duas vezes devolve 422', async () => {
    await setup()
    const created = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers,
      payload: { prompt: 'altere', allowedTools: ['Edit'] },
    })
    const url = `/tasks/${created.json().id}/approval`
    await app.inject({
      method: 'POST',
      url,
      headers,
      payload: { approved: true },
    })

    const again = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: { approved: true },
    })
    expect(again.statusCode).toBe(422)
  })

  it('aprovar tarefa inexistente devolve 404', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/tasks/nada/approval',
      headers,
      payload: { approved: true },
    })
    expect(response.statusCode).toBe(404)
  })
})
