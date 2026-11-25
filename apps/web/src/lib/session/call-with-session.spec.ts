// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { type ApiResult, ApiUnreachableError } from './api'
import { callWithSession } from './call-with-session'
import { refreshSession } from './refresh'

vi.mock('./refresh', () => ({ refreshSession: vi.fn() }))
const refresh = vi.mocked(refreshSession)

const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}

function result(status: number, data: unknown = null): ApiResult {
  return {
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: data === null ? '' : JSON.stringify(data),
  }
}

const ok = result(200, { ok: true })
const unauthorized = (code: string) => result(401, { code, message: 'x' })

beforeEach(() => refresh.mockReset())

describe('callWithSession', () => {
  it('sem sessão: chama sem token e não renova', async () => {
    const send = vi.fn().mockResolvedValue(ok)
    const outcome = await callWithSession({}, new Headers(), send)
    expect(send).toHaveBeenCalledWith(undefined)
    expect(outcome).toEqual({ kind: 'done', result: ok })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('com access token: usa e não renova', async () => {
    const send = vi.fn().mockResolvedValue(ok)
    const outcome = await callWithSession(
      { accessToken: 'at-1', refreshToken: 'rt-1' },
      new Headers(),
      send,
    )
    expect(send).toHaveBeenCalledWith('at-1')
    expect(outcome).toEqual({ kind: 'done', result: ok })
  })

  it('sem access (cookie venceu) e com refresh: renova antes de chamar', async () => {
    refresh.mockResolvedValueOnce({ ok: true, pair })
    const send = vi.fn().mockResolvedValue(ok)
    const outcome = await callWithSession(
      { refreshToken: 'rt-1' },
      new Headers(),
      send,
    )
    expect(refresh).toHaveBeenCalledWith('rt-1', expect.any(Headers))
    expect(send).toHaveBeenCalledWith('at-2')
    expect(outcome).toEqual({ kind: 'done', result: ok, rotated: pair })
  })

  it.each(['invalid_token', 'session_expired'])(
    '401 %s: renova uma vez e repete com o token novo',
    async (code) => {
      refresh.mockResolvedValueOnce({ ok: true, pair })
      const send = vi
        .fn()
        .mockResolvedValueOnce(unauthorized(code))
        .mockResolvedValueOnce(ok)
      const outcome = await callWithSession(
        { accessToken: 'at-1', refreshToken: 'rt-1' },
        new Headers(),
        send,
      )
      expect(send.mock.calls).toEqual([['at-1'], ['at-2']])
      expect(outcome).toEqual({ kind: 'done', result: ok, rotated: pair })
    },
  )

  it('repetição que volta 401 de novo é devolvida como veio (não renova duas vezes)', async () => {
    refresh.mockResolvedValueOnce({ ok: true, pair })
    const again = unauthorized('invalid_token')
    const send = vi
      .fn()
      .mockResolvedValueOnce(unauthorized('invalid_token'))
      .mockResolvedValueOnce(again)
    const outcome = await callWithSession(
      { accessToken: 'at-1', refreshToken: 'rt-1' },
      new Headers(),
      send,
    )
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(outcome).toEqual({ kind: 'done', result: again, rotated: pair })
  })

  it('renovação recusada → sessão encerrada com o código da API', async () => {
    refresh.mockResolvedValueOnce({
      ok: false,
      code: 'refresh_reuse',
      definitive: true,
    })
    const send = vi.fn().mockResolvedValueOnce(unauthorized('invalid_token'))
    await expect(
      callWithSession(
        { accessToken: 'at-1', refreshToken: 'rt-1' },
        new Headers(),
        send,
      ),
    ).resolves.toEqual({ kind: 'ended', code: 'refresh_reuse' })
  })

  it('sem access e renovação recusada → encerrada, sem chamar a API', async () => {
    refresh.mockResolvedValueOnce({
      ok: false,
      code: 'session_expired',
      definitive: true,
    })
    const send = vi.fn()
    await expect(
      callWithSession({ refreshToken: 'rt-1' }, new Headers(), send),
    ).resolves.toEqual({ kind: 'ended', code: 'session_expired' })
    expect(send).not.toHaveBeenCalled()
  })

  it('401 session_revoked → encerrada sem tentar renovar', async () => {
    const send = vi.fn().mockResolvedValueOnce(unauthorized('session_revoked'))
    await expect(
      callWithSession(
        { accessToken: 'at-1', refreshToken: 'rt-1' },
        new Headers(),
        send,
      ),
    ).resolves.toEqual({ kind: 'ended', code: 'session_revoked' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('401 de regra de negócio (invalid_credentials) passa direto', async () => {
    const wrong = unauthorized('invalid_credentials')
    const send = vi.fn().mockResolvedValueOnce(wrong)
    await expect(
      callWithSession(
        { accessToken: 'at-1', refreshToken: 'rt-1' },
        new Headers(),
        send,
      ),
    ).resolves.toEqual({ kind: 'done', result: wrong })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('access vencido sem refresh token → encerrada', async () => {
    const send = vi.fn().mockResolvedValueOnce(unauthorized('invalid_token'))
    await expect(
      callWithSession({ accessToken: 'at-1' }, new Headers(), send),
    ).resolves.toEqual({ kind: 'ended', code: 'invalid_token' })
  })

  it('renovação sem resposta da API → ApiUnreachableError (cookies ficam)', async () => {
    refresh.mockResolvedValueOnce({
      ok: false,
      code: 'unavailable',
      definitive: false,
    })
    await expect(
      callWithSession({ refreshToken: 'rt-1' }, new Headers(), vi.fn()),
    ).rejects.toThrow(ApiUnreachableError)
  })
})
