import type { NextRequest } from 'next/server'

import { apiErrorCode, ApiUnreachableError, callApi } from '@/lib/session/api'
import { callWithSession } from '@/lib/session/call-with-session'
import { readSessionCookies } from '@/lib/session/cookies'
import {
  apiResponse,
  jsonResponse,
  sessionEndedResponse,
  unreachableResponse,
  withRotation,
} from '@/lib/session/responses'

/** Sessão atual: `GET /me` (renova o access se preciso). */
export async function GET(request: NextRequest) {
  const session = readSessionCookies(request.cookies)
  if (!session.accessToken && !session.refreshToken) {
    return jsonResponse({ code: 'invalid_token', message: 'Sem sessão.' }, 401)
  }

  try {
    const outcome = await callWithSession(
      session,
      request.headers,
      (accessToken) =>
        callApi('/me', { incoming: request.headers, accessToken }),
    )
    if (outcome.kind === 'ended') return sessionEndedResponse(outcome.code)
    if (outcome.result.status === 401) {
      return sessionEndedResponse(
        apiErrorCode(outcome.result) ?? 'invalid_token',
      )
    }
    return withRotation(apiResponse(outcome.result), outcome.rotated)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}
