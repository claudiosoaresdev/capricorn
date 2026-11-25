import { serverEnv } from '@capricorn/env/web'

import { trustedClientIp } from './client-ip'

/** Resposta da API para o servidor do Next. */
export type ApiReply = {
  status: number
  /** Corpo JSON, ou `null` (vazio / não JSON). */
  data: unknown
  /** Segundos do `Retry-After` de um 429, ou `null`. */
  retryAfter: number | null
}

/** A API não respondeu (rede, DNS, porta fechada). */
export class ApiUnreachableError extends Error {
  constructor(options?: ErrorOptions) {
    super('API indisponível', options)
    this.name = 'ApiUnreachableError'
  }
}

/** Do navegador só seguem estes; cookies e Host nunca vão para a API. */
const FORWARDED_HEADERS = ['accept-language', 'user-agent']

type CallApiOptions = {
  method?: 'GET' | 'POST'
  /** Corpo JSON. */
  json?: unknown
  accessToken?: string
  /** Cabeçalhos da requisição do navegador (IP confiável, UA, idioma). */
  incoming?: Headers
}

function retryAfterOf(headers: Headers): number | null {
  const value = headers.get('retry-after')
  const seconds = value === null ? Number.NaN : Number(value)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

/**
 * Chamada do servidor do Next para a API (`API_URL`): o next-auth (login,
 * duas etapas, convite, renovação) e os layouts (`/me`). O navegador fala
 * com a API direto (axios), nunca por aqui.
 */
export async function callApi(
  path: string,
  { method = 'GET', json, accessToken, incoming }: CallApiOptions = {},
): Promise<ApiReply> {
  const env = serverEnv()
  const headers = new Headers({ accept: 'application/json' })
  if (incoming) {
    for (const name of FORWARDED_HEADERS) {
      const value = incoming.get(name)
      if (value) headers.set(name, value)
    }
    const ip = trustedClientIp(incoming, env)
    if (ip) headers.set('x-forwarded-for', ip)
  }
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`)
  if (json !== undefined) headers.set('content-type', 'application/json')

  let response: Response
  try {
    response = await fetch(new URL(path, env.API_URL), {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
      cache: 'no-store',
      redirect: 'manual',
    })
  } catch (error) {
    throw new ApiUnreachableError({ cause: error })
  }

  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text) as unknown
    } catch {
      data = null
    }
  }
  return {
    status: response.status,
    data,
    retryAfter: response.status === 429 ? retryAfterOf(response.headers) : null,
  }
}

/** `code` dos erros da API (`{ code, message }`). */
export function apiErrorCode(reply: ApiReply): string | undefined {
  const { data } = reply
  if (typeof data === 'object' && data !== null && 'code' in data) {
    return typeof data.code === 'string' ? data.code : undefined
  }
  return undefined
}
