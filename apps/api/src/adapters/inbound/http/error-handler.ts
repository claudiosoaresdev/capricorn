import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'

import { AuthError, type AuthErrorCode } from '@capricorn/auth'

import {
  ConflictError,
  GoneError,
  PaymentRequiredError,
  UnprocessableError,
} from '../../../application/errors.js'

const AUTH_ERROR_STATUS: Record<AuthErrorCode, number> = {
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

/** Usada quando o erro chega sem mensagem própria (vazia ou igual ao código). */
const AUTH_ERROR_DEFAULT_MESSAGE: Record<AuthErrorCode, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  invalid_token: 'Sessão inválida ou expirada. Entre de novo.',
  invalid_code: 'Código inválido ou expirado.',
  session_expired: 'Sessão expirada. Entre de novo.',
  session_revoked: 'Sessão encerrada. Entre de novo.',
  refresh_reuse: 'Sessão encerrada por segurança. Entre de novo.',
  forbidden: 'Você não tem permissão para isso.',
  not_found: 'Não encontrado.',
  last_owner: 'A empresa precisa de pelo menos um dono.',
  already_member: 'Essa pessoa já faz parte da empresa.',
  weak_password: 'A senha é fraca demais.',
  password_too_long: 'A senha é longa demais.',
  email_not_verified: 'Confirme seu e-mail para continuar.',
  invite_email_mismatch: 'Este convite é para outro e-mail.',
}

const INVALID_REQUEST_MESSAGE = 'Confira os dados enviados.'
const INTERNAL_ERROR_MESSAGE = 'Algo deu errado do nosso lado. Tente de novo.'
const RATE_LIMITED_MESSAGE =
  'Muitas tentativas. Espere um pouco e tente de novo.'

/** Pedido que passou pelo schema mas não fecha (ex.: aceitar convite sem conta e sem nome/senha). */
export class InvalidRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidRequestError'
  }
}

/** Limite de tentativas estourado; `retryAfterSeconds` vai no header `Retry-After`. */
export class TooManyRequestsError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super(RATE_LIMITED_MESSAGE)
    this.name = 'TooManyRequestsError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function messageOf(error: AuthError): string {
  return error.message === '' || error.message === error.code
    ? AUTH_ERROR_DEFAULT_MESSAGE[error.code]
    : error.message
}

export function mapAuthErrorToStatus(code: AuthErrorCode): number {
  return AUTH_ERROR_STATUS[code]
}

/**
 * Traduz erros em respostas HTTP `{ code, message }`: auth (tabela acima), limite do mês
 * esgotado (402, `spending_limit_reached`), conflito com o estado
 * (409, ex.: `project_without_runner`), recurso que não vale mais (410, ex.: `approval_expired`), regra de negócio recusada (422, ex.: `squad_required`),
 * validação do schema
 * (422 `invalid_request`, com os campos) e limite de tentativas (429 `rate_limited`). Erros 4xx
 * do Fastify (ex.: corpo malformado) seguem o padrão dele; 5xx saem genéricos
 * (`internal_error`), com o detalhe só no log.
 */
export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (hasZodFastifySchemaValidationErrors(error)) {
    return reply.code(422).send({
      code: 'invalid_request',
      message: INVALID_REQUEST_MESSAGE,
      issues: error.validation.map((issue) => ({
        path: issue.instancePath.slice(1).replaceAll('/', '.'),
        message: issue.message,
      })),
    })
  }
  if (error instanceof InvalidRequestError) {
    return reply
      .code(422)
      .send({ code: 'invalid_request', message: error.message })
  }
  if (error instanceof TooManyRequestsError) {
    return reply
      .code(429)
      .header('retry-after', error.retryAfterSeconds)
      .send({ code: 'rate_limited', message: error.message })
  }
  if (error instanceof UnprocessableError) {
    return reply.code(422).send({ code: error.code, message: error.message })
  }
  if (error instanceof ConflictError) {
    return reply
      .code(409)
      .send({ ...error.details, code: error.code, message: error.message })
  }
  if (error instanceof PaymentRequiredError) {
    return reply.code(402).send({ code: error.code, message: error.message })
  }
  if (error instanceof GoneError) {
    return reply.code(410).send({ code: error.code, message: error.message })
  }
  if (error instanceof AuthError) {
    return reply
      .code(mapAuthErrorToStatus(error.code))
      .send({ code: error.code, message: messageOf(error) })
  }
  const statusCode = error.statusCode ?? 500
  if (statusCode < 500) return reply.send(error)
  // A mensagem de um erro interno (Prisma, driver, adapter) pode citar tabela, host ou dado.
  request.log.error({ err: error }, 'erro interno')
  return reply
    .code(statusCode)
    .send({ code: 'internal_error', message: INTERNAL_ERROR_MESSAGE })
}
