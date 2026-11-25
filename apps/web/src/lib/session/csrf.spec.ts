// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { crossSiteRejection, isSameOrigin } from './csrf'

function request(method: string, headers: Record<string, string> = {}) {
  return new Request('http://localhost:3000/api/session/login', {
    method,
    headers,
  })
}

describe('isSameOrigin', () => {
  it('Origin igual à origem do app', () => {
    expect(
      isSameOrigin(request('POST', { origin: 'http://localhost:3000' })),
    ).toBe(true)
  })

  it('Origin de outro site é recusado', () => {
    expect(isSameOrigin(request('POST', { origin: 'https://evil.test' }))).toBe(
      false,
    )
  })

  it('Origin "null" é recusado', () => {
    expect(isSameOrigin(request('POST', { origin: 'null' }))).toBe(false)
  })

  it('sem Origin vale Sec-Fetch-Site: same-origin', () => {
    expect(
      isSameOrigin(request('POST', { 'sec-fetch-site': 'same-origin' })),
    ).toBe(true)
    expect(
      isSameOrigin(request('POST', { 'sec-fetch-site': 'same-site' })),
    ).toBe(false)
    expect(isSameOrigin(request('POST'))).toBe(false)
  })

  it('com APP_URL compara com ela, não com o Host da requisição', () => {
    const behindProxy = request('POST', { origin: 'https://capricorn.app' })
    expect(isSameOrigin(behindProxy, 'https://capricorn.app')).toBe(true)
    expect(
      isSameOrigin(
        request('POST', { origin: 'http://localhost:3000' }),
        'https://capricorn.app',
      ),
    ).toBe(false)
  })
})

describe('crossSiteRejection', () => {
  it('GET e HEAD passam sem checagem', () => {
    expect(
      crossSiteRejection(request('GET', { origin: 'https://evil.test' })),
    ).toBeNull()
    expect(crossSiteRejection(request('HEAD'))).toBeNull()
  })

  it('POST/PUT/PATCH/DELETE de outra origem → 403 forbidden', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = crossSiteRejection(
        request(method, { origin: 'https://evil.test' }),
      )
      expect(response?.status).toBe(403)
      await expect(response?.json()).resolves.toMatchObject({
        code: 'forbidden',
      })
    }
  })

  it('POST da mesma origem passa', () => {
    expect(
      crossSiteRejection(request('POST', { origin: 'http://localhost:3000' })),
    ).toBeNull()
  })
})
