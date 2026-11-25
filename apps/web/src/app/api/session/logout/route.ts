import { type NextRequest, NextResponse } from 'next/server'

import { ApiUnreachableError, callApi } from '@/lib/session/api'
import { callWithSession } from '@/lib/session/call-with-session'
import {
  clearChallengeCookie,
  clearSessionCookies,
  readSessionCookies,
  secureCookies,
} from '@/lib/session/cookies'
import { rejectCrossSite } from '@/lib/session/request'

/**
 * Sair: encerra a sessão na API (`POST /auth/logout`) e limpa os cookies —
 * sempre, mesmo se a API falhar.
 */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const session = readSessionCookies(request.cookies)
  if (session.accessToken || session.refreshToken) {
    try {
      await callWithSession(session, request.headers, (accessToken) =>
        callApi('/auth/logout', {
          method: 'POST',
          incoming: request.headers,
          accessToken,
        }),
      )
    } catch (error) {
      if (!(error instanceof ApiUnreachableError)) throw error
    }
  }

  const response = new NextResponse(null, {
    status: 204,
    headers: { 'cache-control': 'no-store' },
  })
  const secure = secureCookies()
  clearSessionCookies(response.cookies, { secure })
  clearChallengeCookie(response.cookies, { secure })
  return response
}
