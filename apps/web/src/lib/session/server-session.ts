import { cache } from 'react'
import { cookies, headers } from 'next/headers'

import type { Me } from '../api/types'
import { apiData, apiErrorCode, ApiUnreachableError, callApi } from './api'
import { readSessionCookies } from './cookies'

export type ServerSession =
  | { status: 'authenticated'; me: Me }
  /** `reason`: código da API quando ela recusou o token. */
  | { status: 'unauthenticated'; reason?: string }
  | { status: 'unavailable' }

/**
 * Sessão para Server Components (layouts): `GET /me` com o access do cookie.
 * Não renova — Server Components não gravam cookies; quem renova numa
 * navegação é o proxy.ts, antes da renderização. Uma chamada por requisição.
 */
export const getServerSession = cache(async (): Promise<ServerSession> => {
  const { accessToken, refreshToken } = readSessionCookies(await cookies())
  // só o refresh: o proxy renova antes da renderização; se ainda falta o
  // access é porque a API não respondeu (recusa limparia os cookies)
  if (!accessToken) {
    return refreshToken
      ? { status: 'unavailable' }
      : { status: 'unauthenticated' }
  }

  try {
    const result = await callApi('/me', {
      incoming: await headers(),
      accessToken,
    })
    if (result.status === 200) {
      return { status: 'authenticated', me: apiData(result) as Me }
    }
    if (result.status === 401) {
      const reason = apiErrorCode(result)
      return reason
        ? { status: 'unauthenticated', reason }
        : { status: 'unauthenticated' }
    }
    return { status: 'unavailable' }
  } catch (error) {
    if (error instanceof ApiUnreachableError) return { status: 'unavailable' }
    throw error
  }
})
