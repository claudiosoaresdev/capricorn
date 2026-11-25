import type { NextRequest, NextResponse } from 'next/server'

/** Par de tokens da API (`POST /auth/login`, `/auth/refresh`, `/auth/2fa/verify`). */
export type TokenPair = {
  accessToken: string
  refreshToken: string
  sessionId: string
  expiresIn: number
}

export function isTokenPair(value: unknown): value is TokenPair {
  if (typeof value !== 'object' || value === null) return false
  const pair = value as Record<string, unknown>
  return (
    typeof pair.accessToken === 'string' &&
    typeof pair.refreshToken === 'string' &&
    typeof pair.sessionId === 'string' &&
    typeof pair.expiresIn === 'number'
  )
}

export const ACCESS_COOKIE = 'cap_at'
export const REFRESH_COOKIE = 'cap_rt'
export const CHALLENGE_COOKIE = 'cap_mfa'

/** O refresh token vence com 30 dias parado (spec). */
export const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60
/**
 * O cookie do access some 30 s antes do token: o proxy/BFF renovam antes de
 * mandar um token que venceria no caminho.
 */
const ACCESS_EARLY_EXPIRY_SECONDS = 30

type CookieWriter = Pick<NextResponse['cookies'], 'set'>
type CookieReader = { get(name: string): { value: string } | undefined }
type CookieOptions = { secure: boolean }

/** Secure só em produção (em dev o app roda em http://localhost). */
export function secureCookies(): boolean {
  return process.env.NODE_ENV === 'production'
}

function base({ secure }: CookieOptions) {
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' }
}

export function writeSessionCookies(
  cookies: CookieWriter,
  pair: TokenPair,
  options: CookieOptions,
) {
  cookies.set(ACCESS_COOKIE, pair.accessToken, {
    ...base(options),
    maxAge: Math.max(pair.expiresIn - ACCESS_EARLY_EXPIRY_SECONDS, 1),
  })
  cookies.set(REFRESH_COOKIE, pair.refreshToken, {
    ...base(options),
    maxAge: REFRESH_MAX_AGE_SECONDS,
  })
}

export function clearSessionCookies(
  cookies: CookieWriter,
  options: CookieOptions,
) {
  cookies.set(ACCESS_COOKIE, '', { ...base(options), maxAge: 0 })
  cookies.set(REFRESH_COOKIE, '', { ...base(options), maxAge: 0 })
}

/** Desafio de duas etapas: só as rotas /api/session o leem. */
export function writeChallengeCookie(
  cookies: CookieWriter,
  challengeToken: string,
  expiresIn: number,
  options: CookieOptions,
) {
  cookies.set(CHALLENGE_COOKIE, challengeToken, {
    ...base(options),
    path: '/api/session',
    maxAge: expiresIn,
  })
}

export function clearChallengeCookie(
  cookies: CookieWriter,
  options: CookieOptions,
) {
  cookies.set(CHALLENGE_COOKIE, '', {
    ...base(options),
    path: '/api/session',
    maxAge: 0,
  })
}

export type SessionCookies = { accessToken?: string; refreshToken?: string }

export function readSessionCookies(
  cookies: CookieReader | NextRequest['cookies'],
): SessionCookies {
  return {
    accessToken: cookies.get(ACCESS_COOKIE)?.value || undefined,
    refreshToken: cookies.get(REFRESH_COOKIE)?.value || undefined,
  }
}
