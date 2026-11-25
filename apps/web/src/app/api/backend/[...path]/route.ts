import { type NextRequest, NextResponse } from 'next/server'

import { ApiUnreachableError, callApi } from '@/lib/session/api'
import { classifyBffPath } from '@/lib/session/bff-paths'
import { callWithSession } from '@/lib/session/call-with-session'
import { readSessionCookies } from '@/lib/session/cookies'
import { rejectCrossSite } from '@/lib/session/request'
import {
  apiResponse,
  sessionEndedResponse,
  unreachableResponse,
  withRotation,
} from '@/lib/session/responses'

type Context = { params: Promise<{ path: string[] }> }

const WITHOUT_BODY = new Set(['GET', 'HEAD'])
/** A API não recebe nada maior que isto do navegador. */
const MAX_BODY_BYTES = 1024 * 1024

function tooLarge() {
  return NextResponse.json(
    { code: 'invalid_request', message: 'Corpo grande demais.' },
    { status: 413 },
  )
}

/**
 * BFF do navegador para a API: `/api/backend/<caminho>` → `API_URL/<caminho>`
 * com o access token do cookie no `Authorization`. Renova uma vez se o access
 * venceu; se a sessão acabou, limpa os cookies e responde 401 com
 * `x-session-ended`. Rotas públicas (cadastro, esqueci a senha…) seguem sem
 * token e sem renovar; rotas que emitem tokens (login, refresh, 2FA…) → 404,
 * só via /api/session. Cookies, Authorization e cabeçalhos de IP do navegador
 * não seguem. Corpo até 1 MB.
 */
async function forward(request: NextRequest, { params }: Context) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const { path } = await params
  const route = classifyBffPath(path)
  if (route === 'blocked') {
    return NextResponse.json({ code: 'not_found' }, { status: 404 })
  }
  const target = `/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`

  let body: Uint8Array<ArrayBuffer> | undefined
  if (!WITHOUT_BODY.has(request.method)) {
    if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
      return tooLarge()
    }
    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.byteLength > MAX_BODY_BYTES) return tooLarge()
    if (bytes.byteLength > 0) body = bytes
  }

  try {
    const outcome = await callWithSession(
      route === 'public' ? {} : readSessionCookies(request.cookies),
      request.headers,
      (accessToken) =>
        callApi(target, {
          method: request.method,
          incoming: request.headers,
          accessToken,
          body,
          contentType: request.headers.get('content-type'),
        }),
    )
    if (outcome.kind === 'ended') return sessionEndedResponse(outcome.code)
    return withRotation(apiResponse(outcome.result), outcome.rotated)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}

export {
  forward as DELETE,
  forward as GET,
  forward as PATCH,
  forward as POST,
  forward as PUT,
}
