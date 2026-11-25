import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'

import { AuthError, type AuthErrorCode } from '@capricorn/auth'

import {
  DomainError,
  TaskNotFoundError,
} from '../../../domain/errors/domain-error.js'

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

export function mapAuthErrorToStatus(code: AuthErrorCode): number {
  return AUTH_ERROR_STATUS[code]
}

/** Traduz erros de domínio em respostas HTTP; o resto (validação, 500) segue o padrão do Fastify. */
export function errorHandler(
  error: FastifyError,
  _request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof AuthError) {
    return reply
      .code(mapAuthErrorToStatus(error.code))
      .send({ code: error.code, message: error.message })
  }
  if (error instanceof TaskNotFoundError) {
    return reply.code(404).send({ message: error.message })
  }
  if (error instanceof DomainError) {
    return reply.code(422).send({ message: error.message })
  }
  return reply.send(error)
}
