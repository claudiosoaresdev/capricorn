import Fastify, { type FastifyInstance } from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { AuthError, type AuthErrorCode } from '@capricorn/auth'

import {
  ConflictError,
  GoneError,
  PaymentRequiredError,
  UnprocessableError,
} from '../../../application/errors.js'
import {
  errorHandler,
  InvalidRequestError,
  mapAuthErrorToStatus,
  TooManyRequestsError,
} from './error-handler.js'

const STATUS_BY_CODE: Record<AuthErrorCode, number> = {
  invalid_credentials: 401,
  invalid_token: 401,
  invalid_code: 401,
  session_expired: 401,
  session_revoked: 401,
  refresh_reuse: 401,
  forbidden: 403,
  not_found: 404,
  last_owner: 409,
  already_member: 409,
  weak_password: 422,
  password_too_long: 422,
  email_not_verified: 422,
  invite_email_mismatch: 422,
}

let app: FastifyInstance

function setup(thrown: () => unknown): FastifyInstance {
  app = Fastify({ logger: false })
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  app.setErrorHandler(errorHandler)
  app.get('/boom', async () => {
    throw thrown()
  })
  app
    .withTypeProvider<ZodTypeProvider>()
    .post(
      '/validated',
      { schema: { body: z.object({ text: z.string().min(1) }) } },
      async () => ({ ok: true }),
    )
  return app
}

describe('mapAuthErrorToStatus', () => {
  it.each(Object.entries(STATUS_BY_CODE))('%s → %i', (code, status) => {
    expect(mapAuthErrorToStatus(code as AuthErrorCode)).toBe(status)
  })
})

describe('errorHandler', () => {
  afterEach(async () => {
    await app.close()
  })

  it.each(Object.entries(STATUS_BY_CODE))(
    'AuthError %s vira %i com { code, message }',
    async (code, status) => {
      setup(() => new AuthError(code as AuthErrorCode, 'Mensagem.'))
      const response = await app.inject({ method: 'GET', url: '/boom' })
      expect(response.statusCode).toBe(status)
      expect(response.json()).toEqual({ code, message: 'Mensagem.' })
    },
  )

  it.each([
    ['sem mensagem', ''],
    ['com o próprio código', 'invalid_token'],
  ])(
    'AuthError %s usa a mensagem pt-BR padrão do código',
    async (_label, message) => {
      setup(() => {
        const error = new AuthError('invalid_token', 'x')
        error.message = message
        return error
      })
      const response = await app.inject({ method: 'GET', url: '/boom' })
      expect(response.json()).toEqual({
        code: 'invalid_token',
        message: 'Sessão inválida ou expirada. Entre de novo.',
      })
    },
  )

  it.each(Object.keys(STATUS_BY_CODE))(
    '%s tem mensagem padrão em pt-BR',
    async (code) => {
      setup(() => new AuthError(code as AuthErrorCode))
      const response = await app.inject({ method: 'GET', url: '/boom' })
      const { message } = response.json()
      expect(message).not.toBe(code)
      expect(message.length).toBeGreaterThan(0)
    },
  )

  it('corpo inválido → 422 invalid_request com os campos', async () => {
    setup(() => new Error('não usado'))
    const response = await app.inject({
      method: 'POST',
      url: '/validated',
      payload: { text: '' },
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({
      code: 'invalid_request',
      message: 'Confira os dados enviados.',
      issues: [{ path: 'text', message: expect.any(String) }],
    })
  })

  it('InvalidRequestError → 422 invalid_request com a mensagem', async () => {
    setup(() => new InvalidRequestError('Falta o nome.'))
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({
      code: 'invalid_request',
      message: 'Falta o nome.',
    })
  })

  it('UnprocessableError → 422 com o código e a mensagem da regra', async () => {
    setup(() => new UnprocessableError('squad_required', 'Escolha um squad.'))
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({
      code: 'squad_required',
      message: 'Escolha um squad.',
    })
  })

  it('ConflictError → 409 com o código, a mensagem e os detalhes', async () => {
    setup(
      () =>
        new ConflictError('project_exists', 'Site já está aberto.', {
          projectId: 'p1',
          code: 'não sobrescreve',
        }),
    )
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'project_exists',
      message: 'Site já está aberto.',
      projectId: 'p1',
    })
  })

  it('GoneError → 410 com o código e a mensagem', async () => {
    setup(() => new GoneError('approval_expired', 'Este pedido expirou.'))
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(410)
    expect(response.json()).toEqual({
      code: 'approval_expired',
      message: 'Este pedido expirou.',
    })
  })

  it('PaymentRequiredError → 402 com o código e a mensagem', async () => {
    setup(
      () =>
        new PaymentRequiredError(
          'spending_limit_reached',
          'Os agentes pararam: o limite do mês da empresa acabou.',
        ),
    )
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(402)
    expect(response.json()).toEqual({
      code: 'spending_limit_reached',
      message: 'Os agentes pararam: o limite do mês da empresa acabou.',
    })
  })

  it('TooManyRequestsError → 429 rate_limited com Retry-After', async () => {
    setup(() => new TooManyRequestsError(90))
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(429)
    expect(response.headers['retry-after']).toBe('90')
    expect(response.json()).toEqual({
      code: 'rate_limited',
      message: 'Muitas tentativas. Espere um pouco e tente de novo.',
    })
  })

  it('erro com statusCode próprio (ex.: corpo malformado) segue o padrão do Fastify', async () => {
    setup(() => new Error('não usado'))
    const response = await app.inject({
      method: 'POST',
      url: '/validated',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    })
    expect(response.statusCode).toBe(400)
  })

  it('erro desconhecido → 500 genérico, sem vazar a mensagem interna', async () => {
    setup(() => new Error('relation "User" violates foreign key'))
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({
      code: 'internal_error',
      message: 'Algo deu errado do nosso lado. Tente de novo.',
    })
    expect(response.body).not.toContain('relation')
  })

  it('erro com statusCode 5xx também sai genérico', async () => {
    setup(() =>
      Object.assign(new Error('pool esgotado em db.interno:5432'), {
        statusCode: 503,
      }),
    )
    const response = await app.inject({ method: 'GET', url: '/boom' })
    expect(response.statusCode).toBe(503)
    expect(response.body).not.toContain('db.interno')
  })
})
