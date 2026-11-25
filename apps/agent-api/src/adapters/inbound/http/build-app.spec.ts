import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { createContainer } from '../../../config/container.js'
import { loadConfig } from '../../../config/env.js'
import {
  FakeAgentBrain,
  FakeCodeExecutor,
  RecordingNotifier,
} from '../../../testing/fakes.js'
import { buildApp } from './build-app.js'

let app: FastifyInstance

async function setup() {
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' })
  const executor = new FakeCodeExecutor()
  const brain = new FakeAgentBrain()
  const container = createContainer(config, {
    executor,
    brain,
    notifier: new RecordingNotifier(),
  })
  app = await buildApp({ config, container })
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
      payload: { text: 'oi' },
    })
    expect(response.json()).toEqual({ reply: 'eco: oi' })
  })

  it('POST /messages valida o corpo', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/messages',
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
      payload: { text: 'oi' },
    })
    expect(response.statusCode).toBe(500)
  })

  it('POST /tasks executa leitura na hora', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/tasks',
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
      payload: { prompt: 'só conversa' },
    })
    expect(response.json().status).toBe('completed')
  })

  it('fluxo de aprovação: pendente → aprovada', async () => {
    const { executor } = await setup()
    const created = await app.inject({
      method: 'POST',
      url: '/tasks',
      payload: { prompt: 'altere', allowedTools: ['Edit'] },
    })
    expect(created.json().status).toBe('pending_approval')
    expect(executor.calls).toHaveLength(0)

    const approved = await app.inject({
      method: 'POST',
      url: `/tasks/${created.json().id}/approval`,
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
      payload: { prompt: 'altere', allowedTools: ['Edit'] },
    })
    const url = `/tasks/${created.json().id}/approval`
    await app.inject({ method: 'POST', url, payload: { approved: true } })

    const again = await app.inject({
      method: 'POST',
      url,
      payload: { approved: true },
    })
    expect(again.statusCode).toBe(422)
  })

  it('aprovar tarefa inexistente devolve 404', async () => {
    await setup()
    const response = await app.inject({
      method: 'POST',
      url: '/tasks/nada/approval',
      payload: { approved: true },
    })
    expect(response.statusCode).toBe(404)
  })
})
