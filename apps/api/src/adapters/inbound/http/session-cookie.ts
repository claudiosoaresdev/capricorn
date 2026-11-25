import type { FastifyReply, FastifyRequest } from 'fastify'

/** Cookie httpOnly com o refresh token do navegador (o web). */
export const REFRESH_COOKIE = 'cap_refresh'

/** Só as rotas de auth leem o cookie (`/auth/refresh`, `/auth/logout`). */
export const REFRESH_COOKIE_PATH = '/auth'

/** O refresh token vence com 30 dias parado (spec §7.3). */
const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

export interface SessionCookieOptions {
  /** Origens do web (CORS_ORIGIN): só elas recebem e mandam o cookie. */
  readonly origins: readonly string[]
  /** `Secure` no cookie (produção). */
  readonly secure: boolean
}

interface TokenPairLike {
  readonly accessToken: string
  readonly refreshToken: string
  readonly sessionId: string
  readonly expiresIn: number
}

/**
 * Pedido do navegador do web: `Origin` presente e numa das origens liberadas. Apps nativos
 * (React Native, Electron) não mandam `Origin` e seguem com o refresh token no corpo.
 * Também é a defesa contra CSRF das rotas que leem o cookie: outra origem não usa a sessão.
 */
export function isWebClient(
  request: FastifyRequest,
  options: SessionCookieOptions,
): boolean {
  const origin = request.headers.origin
  return typeof origin === 'string' && options.origins.includes(origin)
}

function cookieOptions(options: SessionCookieOptions) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: options.secure,
    path: REFRESH_COOKIE_PATH,
  }
}

/**
 * Entrega o par de tokens: para o web, o refresh vai no cookie httpOnly e sai do corpo (o
 * JavaScript da página só vê o access); para os apps, tudo no corpo, como antes.
 */
export function deliverTokens<T extends TokenPairLike>(
  request: FastifyRequest,
  reply: FastifyReply,
  pair: T,
  options: SessionCookieOptions,
): Omit<T, 'refreshToken'> & { refreshToken?: string } {
  if (!isWebClient(request, options)) return pair
  reply.setCookie(REFRESH_COOKIE, pair.refreshToken, {
    ...cookieOptions(options),
    maxAge: REFRESH_MAX_AGE_SECONDS,
  })
  const { refreshToken: _, ...rest } = pair
  return rest
}

/** Apaga o cookie do refresh (sair, sessão que acabou). */
export function clearRefreshCookie(
  reply: FastifyReply,
  options: SessionCookieOptions,
): void {
  reply.clearCookie(REFRESH_COOKIE, cookieOptions(options))
}

/**
 * Refresh token do pedido: o do corpo (apps) ou, só para o web (Origin liberada), o do
 * cookie. Cookie vindo de outra origem é ignorado (CSRF).
 */
export function refreshTokenOf(
  request: FastifyRequest,
  bodyToken: string | undefined,
  options: SessionCookieOptions,
): string | undefined {
  if (bodyToken !== undefined) return bodyToken
  if (!isWebClient(request, options)) return undefined
  return request.cookies[REFRESH_COOKIE] || undefined
}
