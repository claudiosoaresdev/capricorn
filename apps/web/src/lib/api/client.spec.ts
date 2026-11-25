import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { accessToken, renewAccessToken } from './access-token'
import { api, setApiBaseUrl } from './client'
import { setSessionEndedHandler } from './session-ended'

vi.mock('./access-token', () => ({
  accessToken: vi.fn(),
  renewAccessToken: vi.fn(),
}))
const current = vi.mocked(accessToken)
const renew = vi.mocked(renewAccessToken)

type Adapter = (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>

/** Adapter que responde em ordem: número = erro com esse status e código. */
function replies(...answers: ([number, string] | 'ok')[]) {
  const seen: (string | undefined)[] = []
  const adapter: Adapter = vi.fn(async (config) => {
    seen.push(config.headers.get('Authorization') as string | undefined)
    const answer = answers.shift() ?? 'ok'
    if (answer === 'ok') {
      return {
        data: { ok: true },
        status: 200,
        statusText: '',
        headers: {},
        config,
      }
    }
    const [status, code] = answer
    throw new AxiosError('falhou', undefined, config, undefined, {
      status,
      statusText: '',
      headers: new AxiosHeaders(),
      config,
      data: { code },
    })
  })
  return { adapter, seen }
}

beforeEach(() => {
  current.mockReset()
  renew.mockReset()
})
afterEach(() => setSessionEndedHandler(null))

describe('cliente da API', () => {
  it('baseURL vem dos providers (PUBLIC_API_URL)', () => {
    setApiBaseUrl('http://api.test:3333')
    expect(api.defaults.baseURL).toBe('http://api.test:3333')
  })

  it('manda o access token da sessão no Authorization', async () => {
    current.mockResolvedValue('at-1')
    const { adapter, seen } = replies('ok')
    await api.get('/me', { adapter })
    expect(seen).toEqual(['Bearer at-1'])
  })

  it('sem sessão vai sem Authorization', async () => {
    current.mockResolvedValue(null)
    const { adapter, seen } = replies('ok')
    await api.get('/me', { adapter })
    expect(seen).toEqual([undefined])
  })

  it('rotas públicas vão sem Bearer e 401 delas não renova', async () => {
    current.mockResolvedValue('at-1')
    const { adapter, seen } = replies([401, 'invalid_token'])
    await expect(
      api.post('/auth/verify-email?x=1', {}, { adapter }),
    ).rejects.toBeInstanceOf(AxiosError)
    expect(seen).toEqual([undefined])
    expect(current).not.toHaveBeenCalled()
    expect(renew).not.toHaveBeenCalled()
  })

  it.each(['invalid_token', 'session_expired'])(
    '401 %s → renova uma vez e repete com o access novo',
    async (code) => {
      current.mockResolvedValue('at-1')
      renew.mockResolvedValue('at-2')
      const { adapter, seen } = replies([401, code], 'ok')
      const response = await api.get('/me', { adapter })
      expect(response.data).toEqual({ ok: true })
      expect(seen).toEqual(['Bearer at-1', 'Bearer at-2'])
    },
  )

  it('não repete duas vezes', async () => {
    current.mockResolvedValue('at-1')
    renew.mockResolvedValue('at-2')
    const { adapter } = replies([401, 'invalid_token'], [401, 'invalid_token'])
    await expect(api.get('/me', { adapter })).rejects.toBeInstanceOf(AxiosError)
    expect(renew).toHaveBeenCalledTimes(1)
  })

  it('renovação sem sessão → repassa o erro', async () => {
    current.mockResolvedValue('at-1')
    renew.mockResolvedValue(null)
    const { adapter } = replies([401, 'invalid_token'])
    await expect(api.get('/me', { adapter })).rejects.toBeInstanceOf(AxiosError)
  })

  it('401 session_revoked → avisa que a sessão acabou, sem renovar', async () => {
    const handler = vi.fn()
    setSessionEndedHandler(handler)
    current.mockResolvedValue('at-1')
    const { adapter } = replies([401, 'session_revoked'])
    await expect(api.get('/me', { adapter })).rejects.toBeInstanceOf(AxiosError)
    expect(handler).toHaveBeenCalledWith('session_revoked')
    expect(renew).not.toHaveBeenCalled()
  })

  it('outros erros seguem como vieram', async () => {
    current.mockResolvedValue('at-1')
    const forbidden = replies([403, 'forbidden'])
    await expect(
      api.get('/me', { adapter: forbidden.adapter }),
    ).rejects.toBeInstanceOf(AxiosError)
    const other = replies([401, 'invalid_credentials'])
    await expect(
      api.get('/me', { adapter: other.adapter }),
    ).rejects.toBeInstanceOf(AxiosError)
    expect(renew).not.toHaveBeenCalled()
  })

  it('401 sem Bearer (sem sessão) não renova', async () => {
    current.mockResolvedValue(null)
    const { adapter } = replies([401, 'invalid_token'])
    await expect(api.get('/me', { adapter })).rejects.toBeInstanceOf(AxiosError)
    expect(renew).not.toHaveBeenCalled()
  })
})
