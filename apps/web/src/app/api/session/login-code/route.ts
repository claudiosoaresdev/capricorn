import type { NextRequest } from 'next/server'

import { ApiUnreachableError, callApi } from '@/lib/session/api'
import { deviceNameFor } from '@/lib/session/device-name-field'
import { loginSuccessResponse } from '@/lib/session/login-result'
import {
  readJsonObject,
  rejectCrossSite,
  stringField,
} from '@/lib/session/request'
import {
  apiResponse,
  invalidRequestResponse,
  unreachableResponse,
} from '@/lib/session/responses'

/**
 * Entrar com o código do e-mail (`POST /auth/login/code/verify`). Mesmo
 * resultado do login com senha: tokens em cookies httpOnly ou, com duas
 * etapas, o desafio no cookie `cap_mfa` (a rota `two-factor` continua).
 */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossSite(request)
  if (rejected) return rejected

  const body = await readJsonObject(request)
  const email = body && stringField(body, 'email')
  const code = body && stringField(body, 'code')
  if (!body || email === undefined || code === undefined) {
    return invalidRequestResponse()
  }

  try {
    const result = await callApi('/auth/login/code/verify', {
      method: 'POST',
      incoming: request.headers,
      json: {
        email,
        code,
        deviceName: deviceNameFor(
          stringField(body, 'deviceName'),
          request.headers.get('user-agent'),
        ),
      },
    })
    return loginSuccessResponse(result) ?? apiResponse(result)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}
