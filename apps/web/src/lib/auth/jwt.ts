import type { JWT } from 'next-auth/jwt'

import { refreshTokens } from './refresh'
import { sessionTokensFrom } from './tokens'

/**
 * Renova quando falta menos que isto para o access vencer: o navegador pede
 * a sessão com 30 s de folga, então o servidor sempre devolve um access que
 * ainda vale.
 */
export const REFRESH_MARGIN_MS = 60_000

type RotateOptions = {
  /** Renova mesmo se o access ainda vale (a API disse que venceu). */
  force?: boolean
  now?: number
  incoming?: Headers
}

/**
 * Callback `jwt` do next-auth depois do login: devolve o mesmo token se o
 * access ainda vale; senão troca o refresh (`POST /auth/refresh`, com
 * rotação) e guarda o par novo. Troca recusada → `error` com o código da API
 * e sem tokens (a sessão acabou); API fora do ar → o token como está.
 */
export async function rotateIfNeeded(
  token: JWT,
  { force = false, now = Date.now(), incoming }: RotateOptions = {},
): Promise<JWT> {
  if (token.error || !token.refreshToken) return token
  const expiresAt = token.expiresAt ?? 0
  if (!force && expiresAt - now > REFRESH_MARGIN_MS) return token

  const outcome = await refreshTokens(token.refreshToken, incoming)
  if (outcome.ok) {
    return { ...token, ...sessionTokensFrom(outcome.pair, now) }
  }
  if (!outcome.definitive) return token
  return {
    sub: token.sub,
    error: outcome.code,
  }
}
