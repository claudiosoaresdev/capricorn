import { vi } from 'vitest'

/** fetch global falso para as chamadas do servidor do Next à API. */
export function mockApiFetch() {
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('API_URL', 'http://api.test:3333')
  vi.stubEnv('TRUSTED_IP_HEADER', '')
  vi.stubEnv('TRUSTED_PROXY_HOPS', '')
  return fetchMock
}

/** O que o servidor mandou para a API na n-ésima chamada. */
export function sentToApi(fetchMock: ReturnType<typeof mockApiFetch>, n = 0) {
  const [url, init] = fetchMock.mock.calls[n]!
  const body = init?.body
  return {
    url: String(url),
    method: init?.method,
    headers: new Headers(init?.headers),
    body: typeof body === 'string' ? (JSON.parse(body) as unknown) : body,
  }
}
