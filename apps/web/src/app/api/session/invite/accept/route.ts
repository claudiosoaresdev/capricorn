import type { NextRequest } from 'next/server'

import {
  apiData,
  type ApiResult,
  ApiUnreachableError,
  callApi,
} from '@/lib/session/api'
import { callWithSession } from '@/lib/session/call-with-session'
import {
  clearChallengeCookie,
  isTokenPair,
  readSessionCookies,
  secureCookies,
  writeSessionCookies,
} from '@/lib/session/cookies'
import { deviceNameFor } from '@/lib/session/device-name-field'
import {
  readJsonObject,
  rejectCrossSite,
  stringField,
} from '@/lib/session/request'
import {
  apiResponse,
  invalidRequestResponse,
  jsonResponse,
  sessionEndedResponse,
  unreachableResponse,
  withRotation,
} from '@/lib/session/responses'

/** `membershipId` da resposta 200 da API (o resto não vai ao navegador). */
function membershipIdOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null
  const { membershipId } = data as Record<string, unknown>
  return typeof membershipId === 'string' ? membershipId : null
}

/**
 * Aceitar convite (`POST /invites/accept`).
 * - Só `token`: a pessoa logada entra na empresa (Bearer do cookie, renovando
 *   se preciso). Sem sessão → 401 com `x-session-ended`.
 * - `token` + `name` + `password` (+ `deviceName`): cria a conta sem Bearer;
 *   o par de tokens vira cookies httpOnly.
 * O navegador só recebe `{ membershipId }`, nunca tokens.
 */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const body = await readJsonObject(request)
  const token = body && stringField(body, 'token')
  if (!body || !token) return invalidRequestResponse()

  const name = stringField(body, 'name')
  const password = stringField(body, 'password')

  try {
    if (name !== undefined || password !== undefined) {
      if (name === undefined || password === undefined) {
        return invalidRequestResponse()
      }
      return await acceptWithNewAccount(request, {
        token,
        name,
        password,
        deviceName: deviceNameFor(
          stringField(body, 'deviceName'),
          request.headers.get('user-agent'),
        ),
      })
    }
    return await acceptWithSession(request, token)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}

async function acceptWithSession(request: NextRequest, token: string) {
  const session = readSessionCookies(request.cookies)
  if (!session.accessToken && !session.refreshToken) {
    return sessionEndedResponse('invalid_token')
  }

  const outcome = await callWithSession(
    session,
    request.headers,
    (accessToken) =>
      callApi('/invites/accept', {
        method: 'POST',
        incoming: request.headers,
        accessToken,
        json: { token },
      }),
  )
  if (outcome.kind === 'ended') return sessionEndedResponse(outcome.code)
  return withRotation(membershipResponse(outcome.result), outcome.rotated)
}

async function acceptWithNewAccount(
  request: NextRequest,
  input: { token: string; name: string; password: string; deviceName: string },
) {
  const result = await callApi('/invites/accept', {
    method: 'POST',
    incoming: request.headers,
    json: input,
  })
  if (result.status !== 200) return apiResponse(result)

  const data = apiData(result)
  const tokens =
    typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>).tokens
      : undefined
  // conta nova sempre traz a sessão; sem ela o navegador ficaria "aceito"
  // mas sem entrar
  if (!isTokenPair(tokens)) return unreachableResponse()

  const response = membershipResponse(result)
  const secure = secureCookies()
  writeSessionCookies(response.cookies, tokens, { secure })
  clearChallengeCookie(response.cookies, { secure })
  return response
}

/**
 * 200 → só `{ membershipId }` (o corpo da API, que pode ter tokens, nunca
 * passa); erros da API seguem como vieram.
 */
function membershipResponse(result: ApiResult) {
  if (result.status !== 200) return apiResponse(result)
  return jsonResponse({ membershipId: membershipIdOf(apiData(result)) })
}
