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

function messageOf(error: AuthError): string {
  return error.message === '' || error.message === error.code
    ? AUTH_ERROR_DEFAULT_MESSAGE[error.code]
    : error.message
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
      .send({ code: error.code, message: messageOf(error) })
  }
  if (error instanceof TaskNotFoundError) {
    return reply.code(404).send({ message: error.message })
  }
  if (error instanceof DomainError) {
    return reply.code(422).send({ message: error.message })
  }
  return reply.send(error)
}
