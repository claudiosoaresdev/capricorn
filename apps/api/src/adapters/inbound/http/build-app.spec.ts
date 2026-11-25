import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { AuthenticateAccessToken } from '@capricorn/auth'
import { createInMemoryAuthDeps } from '@capricorn/auth/testing'

import { createContainer } from '../../../config/container.js'
import { loadConfig } from '../../../config/env.js'
import { bearer, seedSession } from '../../../testing/auth.js'
import { testEnv } from '../../../testing/env.js'
import {
  FakeAgentBrain,
  FakeCodeExecutor,
  RecordingNotifier,
} from '../../../testing/fakes.js'
import { buildApp } from './build-app.js'

let app: FastifyInstance
let headers: { authorization: string }

async function setup(env: Record<string, string> = {}) {
  const config = loadConfig(
    testEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...env }),
  )
  const executor = new FakeCodeExecutor()
  const brain = new FakeAgentBrain()
  const container = createContainer(config, {
    executor,
    brain,
    notifier: new RecordingNotifier(),
  })
  const authDeps = createInMemoryAuthDeps()
  app = await buildApp({
    config,
    container,
    auth: {
      authenticateAccessToken: new AuthenticateAccessToken(authDeps),
      memberships: authDeps.memberships,
    },
  })
  const { accessToken } = await seedSession(authDeps, { userId: 'user-1' })
  headers = bearer(accessToken)
  return { executor, brain }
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

  it('rota inexistente continua 404', async () => {
    await setup()
    const response = await app.inject({ method: 'GET', url: '/nada' })
    expect(response.statusCode).toBe(404)
  })

  it.each([
    ['false', '127.0.0.1'],
    ['true', '203.0.113.9'],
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
    expect(response.statusCode).toBe(400)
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
