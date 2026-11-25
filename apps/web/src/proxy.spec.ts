// @vitest-environment node
import { NextRequest } from 'next/server'
import type { Session } from 'next-auth'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import proxy from './proxy'

/** Sessão que o `auth()` do next-auth põe em `request.auth`. */
const state = vi.hoisted(() => ({ session: null as Session | null }))
vi.mock('./auth', () => ({
  auth:
    (handler: (request: NextRequest & { auth: Session | null }) => Response) =>
    (request: NextRequest) =>
      handler(Object.assign(request, { auth: state.session })),
}))

const signedIn: Session = {
  expires: '',
  accessToken: 'at-1',
  expiresAt: Date.now() + 600_000,
}

function page(path: string) {
  return new NextRequest(`http://localhost:3000${path}`)
}

async function run(path: string) {
  return (await (proxy as unknown as (r: NextRequest) => Promise<Response>)(
    page(path),
  )) as Response
}

beforeEach(() => {
  state.session = null
})

describe('proxy · páginas protegidas', () => {
  it('sem sessão → /sign-in?next=…', async () => {
    const response = await run('/settings?aba=1')
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in?next=%2Fsettings%3Faba%3D1',
    )
  })

  it('mantém o idioma do prefixo', async () => {
    const response = await run('/en')
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/en/sign-in',
    )
  })

  it('com sessão segue para a página', async () => {
    state.session = signedIn
    const response = await run('/')
    expect(response.headers.get('location')).toBeNull()
  })

  it('passa à renderização o caminho atual (next do layout), sem o idioma', async () => {
    state.session = signedIn
    const request = page('/en/settings?aba=1')
    request.headers.set('x-capricorn-path', '//evil.test')
    const response = (await (
      proxy as unknown as (r: NextRequest) => Promise<Response>
    )(request)) as Response
    expect(response.headers.get('x-middleware-request-x-capricorn-path')).toBe(
      '/settings?aba=1',
    )
  })

  it('sessão encerrada pela API (renovação recusada) → login com o motivo', async () => {
    state.session = { expires: '', error: 'refresh_reuse' }
    const response = await run('/')
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in?reason=refresh_reuse',
    )
  })
})

describe('proxy · telas de entrada', () => {
  it('login sem sessão não redireciona', async () => {
    const response = await run('/sign-in')
    expect(response.headers.get('location')).toBeNull()
  })

  it('convite e links dos e-mails abrem sem sessão', async () => {
    for (const path of [
      '/invites?token=x',
      '/confirm-email?token=x',
      '/reset-password?token=x',
    ]) {
      expect((await run(path)).headers.get('location')).toBeNull()
    }
  })

  it('pt-BR com prefixo continua indo para a URL sem prefixo (next-intl)', async () => {
    const response = await run('/pt-BR/sign-in')
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sign-in',
    )
  })
})
