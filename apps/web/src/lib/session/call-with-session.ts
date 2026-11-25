import { apiErrorCode, type ApiResult, ApiUnreachableError } from './api'
import type { SessionCookies, TokenPair } from './cookies'
import { refreshSession } from './refresh'

export type SessionCallOutcome =
  /** `rotated`: par novo para gravar nos cookies. */
  | { kind: 'done'; result: ApiResult; rotated?: TokenPair }
  /** A sessão acabou (código da API): limpar os cookies e mandar entrar. */
  | { kind: 'ended'; code: string }

/** 401 que um access novo resolve (JWT vencido ou sessão vencida). */
const RENEWABLE = new Set(['invalid_token', 'session_expired'])

async function renew(refreshToken: string, incoming: Headers) {
  const outcome = await refreshSession(refreshToken, incoming)
  if (outcome.ok) return outcome
  if (!outcome.definitive) throw new ApiUnreachableError()
  return outcome
}

/**
 * Chama a API com o access token dos cookies, renovando (uma vez) quando ele
 * falta ou a API diz que venceu. Lança `ApiUnreachableError` se a API não
 * responder (os cookies ficam como estão).
 */
export async function callWithSession(
  { accessToken, refreshToken }: SessionCookies,
  incoming: Headers,
  send: (accessToken: string | undefined) => Promise<ApiResult>,
): Promise<SessionCallOutcome> {
  let rotated: TokenPair | undefined

  if (!accessToken && refreshToken) {
    const renewed = await renew(refreshToken, incoming)
    if (!renewed.ok) return { kind: 'ended', code: renewed.code }
    rotated = renewed.pair
  }

  const token = rotated?.accessToken ?? accessToken
  const result = await send(token)
  if (result.status !== 401 || !token) return done(result, rotated)

  const code = apiErrorCode(result)
  if (code === 'session_revoked') return { kind: 'ended', code }
  if (!code || !RENEWABLE.has(code) || rotated) return done(result, rotated)
  if (!refreshToken) return { kind: 'ended', code }

  const renewed = await renew(refreshToken, incoming)
  if (!renewed.ok) return { kind: 'ended', code: renewed.code }
  return done(await send(renewed.pair.accessToken), renewed.pair)
}

function done(result: ApiResult, rotated?: TokenPair): SessionCallOutcome {
  return rotated ? { kind: 'done', result, rotated } : { kind: 'done', result }
}
