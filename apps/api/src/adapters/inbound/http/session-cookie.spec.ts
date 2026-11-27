import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildTestApp,
  PASSWORD,
  signUpAndLogin,
  type TestApp,
} from '../../../testing/app.js'

const WEB = { origin: 'http://localhost:3000' }
const EVIL = { origin: 'https://evil.test' }

let t: TestApp

beforeEach(async () => {
  t = await buildTestApp()
  await signUpAndLogin(t, { email: 'ana@exemplo.com' })
})
afterEach(async () => {
  await t.app.close()
})

function login(headers: Record<string, string> = {}) {
  return t.call({
    method: 'POST',
    url: '/auth/login',
    headers,
    payload: {
      email: 'ana@exemplo.com',
      password: PASSWORD,
      deviceName: 'Mac',
    },
  })
}

function refreshCookieOf(response: {
  cookies: { name: string; value: string }[]
}) {
  return response.cookies.find((cookie) => cookie.name === 'cap_refresh')
}

describe('refresh token em cookie para o web', () => {
  it('login do web: refresh no cookie httpOnly (Path=/auth, Lax), fora do corpo', async () => {
    const response = await login(WEB)
    expect(response.statusCode).toBe(200)
    expect(response.json()).not.toHaveProperty('refreshToken')
    expect(response.json().accessToken).toEqual(expect.any(String))
    const cookie = refreshCookieOf(response)
    expect(cookie).toMatchObject({
      httpOnly: true,
      path: '/auth',
      sameSite: 'Lax',
    })
    expect(cookie?.value).toEqual(expect.any(String))
  })

  it('apps (sem Origin): refresh no corpo, sem cookie', async () => {
    const response = await login()
    expect(response.json().refreshToken).toEqual(expect.any(String))
    expect(refreshCookieOf(response)).toBeUndefined()
  })

  it('outra origem não ganha cookie', async () => {
    const response = await login(EVIL)
    expect(refreshCookieOf(response)).toBeUndefined()
  })

  it('POST /auth/refresh com o cookie e a origem do web gira o cookie', async () => {
    const first = refreshCookieOf(await login(WEB))!.value
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...WEB, cookie: `cap_refresh=${first}` },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).not.toHaveProperty('refreshToken')
    const rotated = refreshCookieOf(response)!.value
    expect(rotated).not.toBe(first)
  })

  it.each([
    ['outra origem', EVIL],
    ['sem Origin', {}],
  ])('cookie com %s é ignorado (CSRF) → 401', async (_label, headers) => {
    const value = refreshCookieOf(await login(WEB))!.value
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...headers, cookie: `cap_refresh=${value}` },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  it('apps seguem renovando pelo corpo', async () => {
    const { refreshToken } = (await login()).json()
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().refreshToken).toEqual(expect.any(String))
  })

  it('refresh recusado apaga o cookie', async () => {
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...WEB, cookie: 'cap_refresh=nao-existe' },
    })
    expect(response.statusCode).toBe(401)
    expect(refreshCookieOf(response)?.value).toBe('')
  })

  it('cookie vazio vale como ausente: 401 sem chamar o refresh', async () => {
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...WEB, cookie: 'cap_refresh=' },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  it('falha inesperada no refresh não apaga o cookie', async () => {
    vi.spyOn(t.container.auth.refreshSession, 'execute').mockRejectedValueOnce(
      new Error('banco fora'),
    )
    const response = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...WEB, cookie: 'cap_refresh=qualquer' },
    })
    expect(response.statusCode).toBe(500)
    expect(refreshCookieOf(response)).toBeUndefined()
  })

  it('sair revoga a sessão e apaga o cookie', async () => {
    const signedIn = await login(WEB)
    const value = refreshCookieOf(signedIn)!.value
    const response = await t.call({
      method: 'POST',
      url: '/auth/logout',
      token: signedIn.json().accessToken,
      headers: WEB,
    })
    expect(response.statusCode).toBe(204)
    expect(refreshCookieOf(response)?.value).toBe('')
    const after = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      headers: { ...WEB, cookie: `cap_refresh=${value}` },
    })
    expect(after.statusCode).toBe(401)
  })
})
