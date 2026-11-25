// @vitest-environment node
import { NextRequest } from 'next/server'

import { afterEach, describe, expect, it, vi } from 'vitest'

/** Cabeçalhos que o Next repassa à rewrite depois do proxy. */
function forwardedRequestHeaders(response: Response): Headers {
  const names =
    response.headers.get('x-middleware-override-headers')?.split(',') ?? []
  const headers = new Headers()
  for (const name of names) {
    const value = response.headers.get(`x-middleware-request-${name}`)
    if (value !== null) headers.set(name, value)
  }
  return headers
}

async function loadProxy() {
  vi.resetModules()
  return (await import('./proxy')).default
}

function backendRequest(headers: Record<string, string>) {
  return new NextRequest('http://localhost:3000/api/backend/auth/login', {
    method: 'POST',
    headers,
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('proxy /api/backend', () => {
  it('descarta X-Forwarded-For forjado pelo cliente', async () => {
    vi.stubEnv('TRUSTED_IP_HEADER', '')
    vi.stubEnv('TRUSTED_PROXY_HOPS', '')
    const proxy = await loadProxy()

    const response = await proxy(
      backendRequest({
        'x-forwarded-for': '6.6.6.6',
        'x-real-ip': '6.6.6.6',
        forwarded: 'for=6.6.6.6',
        'content-type': 'application/json',
      }),
    )
    const headers = forwardedRequestHeaders(response)

    expect(headers.has('x-forwarded-for')).toBe(false)
    expect(headers.has('x-real-ip')).toBe(false)
    expect(headers.has('forwarded')).toBe(false)
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('com TRUSTED_PROXY_HOPS=1 sobrescreve com o IP do último salto', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1')
    const proxy = await loadProxy()

    const response = await proxy(
      backendRequest({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }),
    )

    expect(forwardedRequestHeaders(response).get('x-forwarded-for')).toBe(
      '203.0.113.7',
    )
  })
})
