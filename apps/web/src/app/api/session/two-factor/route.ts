import type { NextRequest } from 'next/server'

import {
  apiData,
  apiErrorCode,
  ApiUnreachableError,
  callApi,
} from '@/lib/session/api'
import {
  CHALLENGE_COOKIE,
  clearChallengeCookie,
  isTokenPair,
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
  unreachableResponse,
} from '@/lib/session/responses'

/**
 * Segunda etapa do login (`POST /auth/2fa/verify`): código do app (`code`)
 * ou de recuperação (`recoveryCode`) + o desafio guardado em `cap_mfa`.
 */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const body = await readJsonObject(request)
  if (!body) return invalidRequestResponse()

  const challengeToken = request.cookies.get(CHALLENGE_COOKIE)?.value
  if (!challengeToken) {
    return jsonResponse(
      { code: 'invalid_token', message: 'A verificação expirou.' },
      401,
    )
  }

  const code = stringField(body, 'code')
  const recoveryCode = stringField(body, 'recoveryCode')
  try {
    const result = await callApi('/auth/2fa/verify', {
      method: 'POST',
      incoming: request.headers,
      json: {
        challengeToken,
        deviceName: deviceNameFor(
          stringField(body, 'deviceName'),
          request.headers.get('user-agent'),
        ),
        ...(code !== undefined ? { code } : {}),
        ...(recoveryCode !== undefined ? { recoveryCode } : {}),
      },
    })
    const data = apiData(result)
    const secure = secureCookies()

    if (result.status === 200 && isTokenPair(data)) {
      const response = jsonResponse({ ok: true })
      writeSessionCookies(response.cookies, data, { secure })
      clearChallengeCookie(response.cookies, { secure })
      return response
    }
    const response = apiResponse(result)
    // desafio vencido ou gasto: não serve mais
    if (apiErrorCode(result) === 'invalid_token') {
      clearChallengeCookie(response.cookies, { secure })
    }
    return response
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}
