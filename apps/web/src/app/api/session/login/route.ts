import type { NextRequest } from 'next/server'

import { apiData, ApiUnreachableError, callApi } from '@/lib/session/api'
import {
  clearChallengeCookie,
  isTokenPair,
  secureCookies,
  writeChallengeCookie,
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

function isMfaChallenge(
  value: unknown,
): value is { mfaRequired: true; challengeToken: string; expiresIn: number } {
  if (typeof value !== 'object' || value === null) return false
  const challenge = value as Record<string, unknown>
  return (
    challenge.mfaRequired === true &&
    typeof challenge.challengeToken === 'string' &&
    typeof challenge.expiresIn === 'number'
  )
}

/**
 * Entrar com e-mail e senha (`POST /auth/login`). Os tokens ficam em cookies
 * httpOnly; com duas etapas, o desafio fica no cookie `cap_mfa` e o navegador
 * só recebe `{ mfaRequired: true }`.
 */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const body = await readJsonObject(request)
  const email = body && stringField(body, 'email')
  const password = body && stringField(body, 'password')
  if (!body || email === undefined || password === undefined) {
    return invalidRequestResponse()
  }

  try {
    const result = await callApi('/auth/login', {
      method: 'POST',
      incoming: request.headers,
      json: {
        email,
        password,
        deviceName: deviceNameFor(
          stringField(body, 'deviceName'),
          request.headers.get('user-agent'),
        ),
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
    if (result.status === 200 && isMfaChallenge(data)) {
      const response = jsonResponse({
        mfaRequired: true,
        expiresIn: data.expiresIn,
      })
      writeChallengeCookie(
        response.cookies,
        data.challengeToken,
        data.expiresIn,
        { secure },
      )
      return response
    }
    return apiResponse(result)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}
