// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockApiFetch, sentToApi } from '@/testing/api-fetch'

import {
  AuthCodeError,
  authorizeCredentials,
  type ChallengeStore,
  failureCode,
} from './credentials'

const pair = {
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  sessionId: 'sid-1',
  expiresIn: 900,
}
const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let fetchMock: ReturnType<typeof mockApiFetch>
let challenge: ChallengeStore & { value?: string }

function store(initial?: string) {
  const state: ChallengeStore & { value?: string } = {
    value: initial,
    get: () => state.value,
    set: vi.fn((value: string) => {
      state.value = value
    }),
    clear: vi.fn(() => {
      state.value = undefined
    }),
  }
  return state
}

const incoming = new Headers({ 'user-agent': chromeOnMac })

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.catch((failure: unknown) => failure)
  expect(error).toBeInstanceOf(AuthCodeError)
  return (error as AuthCodeError).code
}

beforeEach(() => {
  fetchMock = mockApiFetch()
  challenge = store()
  vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('authorizeCredentials', () => {
  it('senha → POST /auth/login com o aparelho; devolve os tokens', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    const user = await authorizeCredentials(
      { kind: 'password', email: 'ana@x.dev', password: 'senha' },
      incoming,
      challenge,
    )
    expect(user).toEqual({
      id: 'sid-1',
      accessToken: 'at-1',
      refreshToken: 'rt-1',
      sessionId: 'sid-1',
      expiresAt: 1_000_000 + 900_000,
    })
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/login')
    expect(sent.body).toEqual({
      email: 'ana@x.dev',
      password: 'senha',
      deviceName: 'Chrome no macOS',
    })
    expect(challenge.clear).toHaveBeenCalled()
  })

  it('o nome do aparelho do navegador vence o do User-Agent', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await authorizeCredentials(
      {
        kind: 'code',
        email: 'a@x.dev',
        code: '482913',
        deviceName: ' Meu Mac ',
      },
      incoming,
      challenge,
    )
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/login/code/verify')
    expect(sent.body).toEqual({
      email: 'a@x.dev',
      code: '482913',
      deviceName: 'Meu Mac',
    })
  })

  it('duas etapas pedidas → guarda o desafio e falha com mfa_required', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        mfaRequired: true,
        challengeToken: 'ch-1',
        expiresIn: 300,
      }),
    )
    expect(
      await codeOf(
        authorizeCredentials(
          { kind: 'password', email: 'a@x.dev', password: 's' },
          incoming,
          challenge,
        ),
      ),
    ).toBe('mfa_required')
    expect(challenge.set).toHaveBeenCalledWith('ch-1', 300)
  })

  it('segunda etapa → POST /auth/2fa/verify com o desafio do cookie', async () => {
    challenge = store('ch-1')
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await authorizeCredentials(
      { kind: 'two-factor', recoveryCode: 'k7qm-2x9d' },
      incoming,
      challenge,
    )
    expect(sentToApi(fetchMock).body).toEqual({
      challengeToken: 'ch-1',
      deviceName: 'Chrome no macOS',
      recoveryCode: 'k7qm-2x9d',
    })
    expect(challenge.value).toBeUndefined()
  })

  it('segunda etapa com código do app', async () => {
    challenge = store('ch-1')
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await authorizeCredentials(
      { kind: 'two-factor', code: '123456' },
      incoming,
      challenge,
    )
    expect(sentToApi(fetchMock).body).toMatchObject({ code: '123456' })
  })

  it('segunda etapa sem desafio → invalid_token, sem chamar a API', async () => {
    expect(
      await codeOf(
        authorizeCredentials(
          { kind: 'two-factor', code: '1' },
          incoming,
          challenge,
        ),
      ),
    ).toBe('invalid_token')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('desafio vencido na API → apaga o cookie', async () => {
    challenge = store('ch-velho')
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_token' }, { status: 401 }),
    )
    expect(
      await codeOf(
        authorizeCredentials(
          { kind: 'two-factor', code: '1' },
          incoming,
          challenge,
        ),
      ),
    ).toBe('invalid_token')
    expect(challenge.clear).toHaveBeenCalled()
  })

  it('convite com conta nova → POST /invites/accept; a sessão vem em tokens', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ membershipId: 'm-1', tokens: pair }),
    )
    const user = await authorizeCredentials(
      {
        kind: 'invite',
        token: 'conv',
        name: 'Bia',
        password: 'senha-forte-12',
      },
      incoming,
      challenge,
    )
    expect(user.accessToken).toBe('at-1')
    expect(sentToApi(fetchMock).body).toEqual({
      token: 'conv',
      name: 'Bia',
      password: 'senha-forte-12',
      deviceName: 'Chrome no macOS',
    })
  })

  it('erro da API → AuthCodeError com o código; 429 leva os segundos', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_credentials' }, { status: 401 }),
    )
    const input = { kind: 'password', email: 'a@x.dev', password: 's' }
    expect(await codeOf(authorizeCredentials(input, incoming, challenge))).toBe(
      'invalid_credentials',
    )
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: 'rate_limited' },
        { status: 429, headers: { 'retry-after': '690' } },
      ),
    )
    expect(await codeOf(authorizeCredentials(input, incoming, challenge))).toBe(
      'rate_limited:690',
    )
  })

  it('API fora → network; resposta estranha → unknown', async () => {
    const input = { kind: 'password', email: 'a@x.dev', password: 's' }
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await codeOf(authorizeCredentials(input, incoming, challenge))).toBe(
      'network',
    )
    fetchMock.mockResolvedValueOnce(Response.json({ outra: 'coisa' }))
    expect(await codeOf(authorizeCredentials(input, incoming, challenge))).toBe(
      'unknown',
    )
  })

  it('kind desconhecido ou campo faltando → invalid_request', async () => {
    expect(
      await codeOf(
        authorizeCredentials({ kind: 'magia' }, incoming, challenge),
      ),
    ).toBe('invalid_request')
    expect(
      await codeOf(
        authorizeCredentials(
          { kind: 'password', email: 'a' },
          incoming,
          challenge,
        ),
      ),
    ).toBe('invalid_request')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('outros erros sobem', async () => {
    fetchMock.mockImplementationOnce(() => {
      throw new Error('bug')
    })
    await expect(
      authorizeCredentials(
        { kind: 'password', email: 'a', password: 'b' },
        incoming,
        challenge,
      ),
    ).rejects.toThrow()
  })
})

describe('failureCode', () => {
  const reply = (status: number, data: unknown) => ({
    status,
    data,
    retryAfter: null,
  })

  it('429 sem Retry-After', () => {
    expect(failureCode(reply(429, null))).toBe('rate_limited:')
  })

  it('422 apontando o token → invalid_token; outro 422 → o código', () => {
    expect(
      failureCode(
        reply(422, {
          code: 'invalid_request',
          issues: [{ path: 'token', message: 'x' }],
        }),
      ),
    ).toBe('invalid_token')
    expect(
      failureCode(
        reply(422, { code: 'weak_password', issues: [{ path: 'password' }] }),
      ),
    ).toBe('weak_password')
    expect(
      failureCode(reply(422, { code: 'invalid_request', issues: 'x' })),
    ).toBe('invalid_request')
  })

  it('sem código: 5xx → network, resto → unknown', () => {
    expect(failureCode(reply(502, null))).toBe('network')
    expect(failureCode(reply(400, 'texto'))).toBe('unknown')
  })
})
