import { cache } from 'react'
import { headers } from 'next/headers'

import { auth } from '@/auth'

import type { Me } from '../api/types'
import { ApiUnreachableError, callApi } from './api'

export type ServerMe =
  | { status: 'authenticated'; me: Me }
  /** `reason`: código da API quando a sessão acabou. */
  | { status: 'unauthenticated'; reason?: string }
  | { status: 'unavailable' }

/**
 * Quem está logado, para Server Components (layouts): a sessão do next-auth
 * e `GET /me` na API com o access token dela. Uma chamada por requisição.
 */
export const getServerMe = cache(async (): Promise<ServerMe> => {
  const session = await auth()
  if (!session?.accessToken) {
    return session?.error
      ? { status: 'unauthenticated', reason: session.error }
      : { status: 'unauthenticated' }
  }
  try {
    const reply = await callApi('/me', {
      accessToken: session.accessToken,
      incoming: await headers(),
    })
    if (reply.status === 200) {
      return { status: 'authenticated', me: reply.data as Me }
    }
    if (reply.status === 401) {
      const { data } = reply
      const reason =
        typeof data === 'object' &&
        data !== null &&
        'code' in data &&
        typeof data.code === 'string'
          ? data.code
          : undefined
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
