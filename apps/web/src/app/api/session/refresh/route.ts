import type { NextRequest } from 'next/server'

import { readSessionCookies } from '@/lib/session/cookies'
import { refreshSession } from '@/lib/session/refresh'
import { rejectCrossSite } from '@/lib/session/request'
import {
  jsonResponse,
  sessionEndedResponse,
  unreachableResponse,
  withRotation,
} from '@/lib/session/responses'

/** Renova a sessão já (uso interno; o BFF e o proxy renovam sozinhos). */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const { refreshToken } = readSessionCookies(request.cookies)
  if (!refreshToken) {
    return jsonResponse({ code: 'invalid_token', message: 'Sem sessão.' }, 401)
  }

  const outcome = await refreshSession(refreshToken, request.headers)
  if (outcome.ok) return withRotation(jsonResponse({ ok: true }), outcome.pair)
  if (outcome.definitive) return sessionEndedResponse(outcome.code)
  return unreachableResponse()
}
