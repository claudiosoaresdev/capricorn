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
    return loginSuccessResponse(result) ?? apiResponse(result)
  } catch (error) {
    if (error instanceof ApiUnreachableError) return unreachableResponse()
    throw error
  }
}
