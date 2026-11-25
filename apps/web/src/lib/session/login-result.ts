import type { NextResponse } from 'next/server'

import { apiData, type ApiResult } from './api'
import {
  clearChallengeCookie,
  isTokenPair,
  secureCookies,
  writeChallengeCookie,
  writeSessionCookies,
} from './cookies'
import { jsonResponse } from './responses'

type MfaChallenge = {
  mfaRequired: true
  challengeToken: string
  expiresIn: number
}

function isMfaChallenge(value: unknown): value is MfaChallenge {
  if (typeof value !== 'object' || value === null) return false
  const challenge = value as Record<string, unknown>
  return (
    challenge.mfaRequired === true &&
    typeof challenge.challengeToken === 'string' &&
    typeof challenge.expiresIn === 'number'
  )
}

/**
 * Login que deu certo (`/auth/login`, `/auth/login/code/verify`): o par de
 * tokens vira cookies httpOnly e o navegador recebe `{ ok: true }`; com duas
 * etapas, o desafio fica no cookie `cap_mfa` e o navegador recebe
 * `{ mfaRequired: true, expiresIn }`. Devolve `null` para qualquer outra
 * resposta (erro da API, que segue como veio).
 */
export function loginSuccessResponse(result: ApiResult): NextResponse | null {
  if (result.status !== 200) return null
  const data = apiData(result)
  const secure = secureCookies()

  if (isTokenPair(data)) {
    const response = jsonResponse({ ok: true })
    writeSessionCookies(response.cookies, data, { secure })
    clearChallengeCookie(response.cookies, { secure })
    return response
  }
  if (isMfaChallenge(data)) {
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
  return null
}
