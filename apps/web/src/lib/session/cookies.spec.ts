// @vitest-environment node
import { NextRequest, NextResponse } from 'next/server'

import { describe, expect, it } from 'vitest'

import {
  ACCESS_COOKIE,
  CHALLENGE_COOKIE,
  clearChallengeCookie,
  clearSessionCookies,
  readSessionCookies,
  REFRESH_COOKIE,
  writeChallengeCookie,
  writeSessionCookies,
} from './cookies'

const pair = {
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  sessionId: 'sid-1',
  expiresIn: 900,
}

describe('cookies da sessão', () => {
  it('grava access e refresh httpOnly, SameSite=Lax, path /', () => {
    const response = NextResponse.json({})
    writeSessionCookies(response.cookies, pair, { secure: false })

    expect(response.cookies.get(ACCESS_COOKIE)).toMatchObject({
      value: 'at-1',
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false,
      // some 30 s antes do token: o proxy renova antes de o token vencer
      maxAge: 870,
    })
    expect(response.cookies.get(REFRESH_COOKIE)).toMatchObject({
      value: 'rt-1',
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    })
  })

  it('Secure em produção', () => {
    const response = NextResponse.json({})
    writeSessionCookies(response.cookies, pair, { secure: true })
    expect(response.cookies.get(ACCESS_COOKIE)?.secure).toBe(true)
    expect(response.cookies.get(REFRESH_COOKIE)?.secure).toBe(true)
  })

  it('limpar expira os dois (Max-Age=0)', () => {
    const response = NextResponse.json({})
    clearSessionCookies(response.cookies, { secure: false })
    const header = response.headers.getSetCookie().join('\n')
    expect(header).toMatch(/cap_at=; Path=\/; .*Max-Age=0/)
    expect(header).toMatch(/cap_rt=; Path=\/; .*Max-Age=0/)
  })

  it('desafio de duas etapas: httpOnly, só em /api/session, vale o tempo do desafio', () => {
    const response = NextResponse.json({})
    writeChallengeCookie(response.cookies, 'ch-1', 300, { secure: false })
    expect(response.cookies.get(CHALLENGE_COOKIE)).toMatchObject({
      value: 'ch-1',
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/session',
      maxAge: 300,
    })

    const cleared = NextResponse.json({})
    clearChallengeCookie(cleared.cookies, { secure: false })
    expect(cleared.headers.getSetCookie()[0]).toMatch(
      /cap_mfa=; Path=\/api\/session; .*Max-Age=0/,
    )
  })

  it('lê os tokens da requisição', () => {
    const request = new NextRequest('http://localhost:3000/', {
      headers: { cookie: 'cap_at=at-1; cap_rt=rt-1; outro=x' },
    })
    expect(readSessionCookies(request.cookies)).toEqual({
      accessToken: 'at-1',
      refreshToken: 'rt-1',
    })
    expect(
      readSessionCookies(new NextRequest('http://localhost:3000/').cookies),
    ).toEqual({ accessToken: undefined, refreshToken: undefined })
  })
})
