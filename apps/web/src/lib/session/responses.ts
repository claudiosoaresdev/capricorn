import { NextResponse } from 'next/server'

import { SESSION_ENDED_HEADER } from '../api/session-ended'
import type { ApiResult } from './api'
import {
  clearSessionCookies,
  secureCookies,
  type TokenPair,
  writeSessionCookies,
} from './cookies'

/** Da resposta da API só seguem estes cabeçalhos para o navegador. */
const PASSED_HEADERS = ['content-type', 'retry-after']

/** Resposta da API repassada ao navegador (status, corpo, cabeçalhos úteis). */
export function apiResponse(result: ApiResult): NextResponse {
  const headers = new Headers({ 'cache-control': 'no-store' })
  for (const name of PASSED_HEADERS) {
    const value = result.headers.get(name)
    if (value) headers.set(name, value)
  }
  const empty = result.status === 204 || result.status === 304 || !result.text
  return new NextResponse(empty ? null : result.text, {
    status: result.status,
    headers,
  })
}

/** JSON do próprio app (sem cache). */
export function jsonResponse(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

/** Grava o par novo, se a chamada renovou a sessão. */
export function withRotation(
  response: NextResponse,
  rotated: TokenPair | undefined,
): NextResponse {
  if (rotated) {
    writeSessionCookies(response.cookies, rotated, { secure: secureCookies() })
  }
  return response
}

/**
 * A sessão acabou (renovação recusada / sessão revogada): limpa os cookies e
 * responde 401 `{ code }` com `x-session-ended` — o cliente axios usa esse
 * cabeçalho para mandar a pessoa entrar de novo.
 */
export function sessionEndedResponse(code: string): NextResponse {
  const response = jsonResponse({ code }, 401)
  response.headers.set(SESSION_ENDED_HEADER, code)
  clearSessionCookies(response.cookies, { secure: secureCookies() })
  return response
}

/** A API não respondeu: 502 (os cookies ficam como estão). */
export function unreachableResponse(): NextResponse {
  return jsonResponse(
    { code: 'unavailable', message: 'API indisponível.' },
    502,
  )
}

/** Corpo do navegador que não é o JSON esperado. */
export function invalidRequestResponse(): NextResponse {
  return jsonResponse(
    { code: 'invalid_request', message: 'Confira os dados enviados.' },
    422,
  )
}
