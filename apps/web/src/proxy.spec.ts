// @vitest-environment node
import { NextRequest } from 'next/server'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockApiFetch, setCookies } from '@/testing/route'

const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function loadProxy() {
  vi.resetModules()
  return (await import('./proxy')).default
}

function page(path: string, cookies: Record<string, string> = {}) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  })
}

/** Cookie que o Next repassa à renderização depois do proxy. */
function forwardedCookie(response: Response) {
  return response.headers.get('x-middleware-request-cookie') ?? ''
}

describe('proxy · páginas protegidas', () => {
  it('sem refresh token → /sign-in?next=…', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/settings?aba=1'))
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in?next=%2Fsettings%3Faba%3D1',
    )
  })

  it('mantém o idioma do prefixo', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/en'))
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/en/sign-in',
    )
  })

  it('com sessão segue para a página', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/', { cap_at: 'at-1', cap_rt: 'rt-1' }))
    expect(response.headers.get('location')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('só o access (sem refresh) também segue: o layout confere na API, sem laço com o login', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/settings', { cap_at: 'at-1' }))
    expect(response.headers.get('location')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('passa à renderização o caminho atual (next do layout), sem o idioma', async () => {
    const proxy = await loadProxy()
    const request = page('/en/settings?aba=1', {
      cap_at: 'at-1',
      cap_rt: 'rt-1',
    })
    request.headers.set('x-capricorn-path', '//evil.test')
    const response = await proxy(request)
    expect(response.headers.get('x-middleware-request-x-capricorn-path')).toBe(
      '/settings?aba=1',
    )
  })

  it('access vencido: renova, grava os cookies e passa o token novo à renderização', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    const proxy = await loadProxy()

    const response = await proxy(page('/', { cap_rt: 'rt-1' }))

    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      'http://api.test:3333/auth/refresh',
    )
    expect(response.headers.get('location')).toBeNull()
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-2;.*HttpOnly/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-2;.*HttpOnly/)
    expect(forwardedCookie(response)).toContain('cap_at=at-2')
    expect(forwardedCookie(response)).toContain('cap_rt=rt-2')
  })

  it('renovação recusada → limpa os cookies e vai ao login com o motivo', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'session_expired' }, { status: 401 }),
    )
    const proxy = await loadProxy()

    const response = await proxy(page('/', { cap_rt: 'rt-1' }))

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in?reason=session_expired',
    )
    expect(setCookies(response).cap_rt).toMatch(/Max-Age=0/)
  })
})

describe('proxy · telas de entrada', () => {
  it('login sem sessão não redireciona', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/sign-in'))
    expect(response.headers.get('location')).toBeNull()
  })

  it('pt-BR com prefixo continua indo para a URL sem prefixo (next-intl)', async () => {
    const proxy = await loadProxy()
    const response = await proxy(page('/pt-BR/sign-in'))
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in',
    )
  })
})
