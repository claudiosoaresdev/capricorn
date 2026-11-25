import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'

import { type AuthenticateAccessToken, AuthError } from '@capricorn/auth'

export interface RequestAuth {
  readonly userId: string
  readonly sessionId: string
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Rota aberta: o plugin `authenticate` não exige token. */
    public?: boolean
  }

  interface FastifyRequest {
    /** Quem fez a requisição. Fica `null` só em rotas com `config: { public: true }`. */
    auth: RequestAuth
  }
}

export interface AuthenticateOptions {
  readonly authenticateAccessToken: Pick<AuthenticateAccessToken, 'execute'>
}

const BEARER = /^Bearer\s+(\S+)$/i

/** Token de `Authorization: Bearer <token>`, ou `null` sem o header (ou em outro esquema). */
export function bearerTokenOf(request: FastifyRequest): string | null {
  return BEARER.exec(request.headers.authorization ?? '')?.[1] ?? null
}

function readBearer(request: FastifyRequest): string {
  const token = bearerTokenOf(request)
  if (token === null) {
    throw new AuthError('invalid_token', 'Entre na sua conta para continuar.')
  }
  return token
}

export function isPublicRoute(request: FastifyRequest): boolean {
  return request.routeOptions.config.public === true
}

/**
 * Exige `Authorization: Bearer <token de acesso>` em toda rota do escopo, exceto as
 * marcadas com `config: { public: true }`. Valida o JWT e a sessão e põe `request.auth`.
 */
const authenticatePlugin: FastifyPluginAsync<AuthenticateOptions> = async (
  app,
  { authenticateAccessToken },
) => {
  app.decorateRequest('auth', null as unknown as RequestAuth)

  app.addHook('onRequest', async (request) => {
    if (isPublicRoute(request)) return
    request.auth = await authenticateAccessToken.execute({
      accessToken: readBearer(request),
    })
  })
}

export const authenticate = fp(authenticatePlugin, {
  name: 'authenticate',
  fastify: '5.x',
})
