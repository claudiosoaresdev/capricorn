import { beforeEach, describe, expect, it, vi } from 'vitest'

import { REFRESH_MARGIN_MS, rotateIfNeeded } from './jwt'
import { refreshTokens } from './refresh'

vi.mock('./refresh', () => ({ refreshTokens: vi.fn() }))
const refresh = vi.mocked(refreshTokens)

const now = 1_000_000
const token = {
  sub: 'sid',
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  sessionId: 'sid',
  expiresAt: now + 10 * 60_000,
}
const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}

describe('rotateIfNeeded', () => {
  beforeEach(() => refresh.mockReset())

  it('access ainda no prazo → o mesmo token', async () => {
    expect(await rotateIfNeeded(token, { now })).toBe(token)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('perto de vencer → troca o refresh e guarda o par novo', async () => {
    refresh.mockResolvedValueOnce({ ok: true, pair })
    const expiring = { ...token, expiresAt: now + REFRESH_MARGIN_MS - 1 }
    expect(await rotateIfNeeded(expiring, { now })).toEqual({
      ...token,
      accessToken: 'at-2',
      refreshToken: 'rt-2',
      expiresAt: now + 900_000,
    })
    expect(refresh).toHaveBeenCalledWith('rt-1', undefined)
  })

  it('force renova mesmo no prazo', async () => {
    refresh.mockResolvedValueOnce({ ok: true, pair })
    const rotated = await rotateIfNeeded(token, { now, force: true })
    expect(rotated.refreshToken).toBe('rt-2')
  })

  it('recusa definitiva → só o error (sem tokens)', async () => {
    refresh.mockResolvedValueOnce({
      ok: false,
      code: 'refresh_reuse',
      definitive: true,
    })
    expect(await rotateIfNeeded(token, { now, force: true })).toEqual({
      sub: 'sid',
      error: 'refresh_reuse',
    })
  })

  it('API fora → o token como está', async () => {
    refresh.mockResolvedValueOnce({
      ok: false,
      code: 'unavailable',
      definitive: false,
    })
    expect(await rotateIfNeeded(token, { now, force: true })).toBe(token)
  })

  it('token encerrado ou sem refresh não tenta', async () => {
    const ended = { sub: 'sid', error: 'refresh_reuse' }
    expect(await rotateIfNeeded(ended, { force: true })).toBe(ended)
    const bare = { sub: 'x' }
    expect(await rotateIfNeeded(bare, { force: true })).toBe(bare)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sem expiresAt conta como vencido', async () => {
    refresh.mockResolvedValueOnce({ ok: true, pair })
    const { expiresAt: _, ...noExpiry } = token
    const rotated = await rotateIfNeeded(noExpiry)
    expect(rotated.accessToken).toBe('at-2')
  })
})
