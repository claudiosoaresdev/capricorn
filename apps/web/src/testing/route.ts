import { NextRequest } from 'next/server'

import { vi } from 'vitest'

/** fetch global falso para as chamadas do servidor à API. */
export function mockApiFetch() {
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('API_URL', 'http://api.test:3333')
  vi.stubEnv('APP_URL', '')
  vi.stubEnv('TRUSTED_IP_HEADER', '')
  vi.stubEnv('TRUSTED_PROXY_HOPS', '')
  return fetchMock
}

/** Requisição do navegador ao app (mesma origem por padrão). */
export function appRequest(
  path: string,
  {
    method = 'GET',
    cookies = {},
    headers = {},
    json,
    body,
  }: {
    method?: string
    cookies?: Record<string, string>
    headers?: Record<string, string>
    json?: unknown
    body?: string
  } = {},
) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
  const all = new Headers({ origin: 'http://localhost:3000', ...headers })
  if (cookie) all.set('cookie', cookie)
  if (json !== undefined) all.set('content-type', 'application/json')
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: all,
    body: json !== undefined ? JSON.stringify(json) : body,
  })
}

/** O que o servidor mandou para a API na n-ésima chamada. */
export function sentToApi(fetchMock: ReturnType<typeof mockApiFetch>, n = 0) {
  const [url, init] = fetchMock.mock.calls[n]!
  const headers = new Headers(init?.headers)
  const body = init?.body
  return {
    url: String(url),
    method: init?.method,
    headers,
    body:
      typeof body === 'string'
        ? body
        : body instanceof Uint8Array
          ? new TextDecoder().decode(body)
          : body,
  }
}

/** Set-Cookie da resposta por nome. */
export function setCookies(response: Response): Record<string, string> {
  const map: Record<string, string> = {}
  for (const line of response.headers.getSetCookie()) {
    const name = line.slice(0, line.indexOf('='))
    map[name] = line
  }
  return map
}
