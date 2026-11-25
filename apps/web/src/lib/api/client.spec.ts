import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import {
  api,
  ensureAccessToken,
  refreshAccessToken,
  setApiBaseUrl,
} from './client'
import { setSessionEndedHandler } from './session-ended'

type Answer = 'ok' | 'token' | [number, string]

/**
 * Adapter falso: responde em ordem; anota a URL e o Authorization de cada
 * pedido. `token` = resposta do `/auth/refresh` com o access `at-new`.
 */
function adapterWith(...answers: Answer[]) {
  const seen: { url: string; auth: string | undefined }[] = []
  const adapter = vi.fn(
    async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      seen.push({
        url: config.url ?? '',
        auth: (config.headers.get('Authorization') as string) ?? undefined,
      })
      const answer = answers.shift() ?? 'ok'
      const respond = (data: unknown) => ({
        data,
        status: 200,
        statusText: '',
        headers: {},
        config,
      })
      if (answer === 'ok') return respond({ ok: true })
      if (answer === 'token') {
        return respond({
          accessToken: 'at-new',
          sessionId: 's',
          expiresIn: 900,
        })
      }
      const [status, code] = answer
      throw new AxiosError('falhou', undefined, config, undefined, {
        status,
        statusText: '',
        headers: new AxiosHeaders(),
        config,
        data: { code },
      })
    },
  )
  api.defaults.adapter = adapter
  return { adapter, seen }
}

const original = api.defaults.adapter

beforeEach(() => {
  useAuthStore.getState().clear()
})
afterEach(() => {
  api.defaults.adapter = original
  setSessionEndedHandler(null)
})

describe('cliente da API', () => {
  it('baseURL dos providers e cookies (withCredentials)', () => {
    setApiBaseUrl('http://api.test:3333')
    expect(api.defaults.baseURL).toBe('http://api.test:3333')
    expect(api.defaults.withCredentials).toBe(true)
  })

  it('manda o access em memória no Authorization', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith('ok')
    await api.get('/me')
    expect(seen[0]?.auth).toBe('Bearer at-1')
  })

  it('rotas públicas vão sem Bearer e 401 delas não renova', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith([401, 'invalid_token'])
    await expect(api.post('/auth/verify-email', {})).rejects.toBeInstanceOf(
      AxiosError,
    )
    expect(seen).toEqual([{ url: '/auth/verify-email', auth: undefined }])
  })

  it.each(['invalid_token', 'session_expired'])(
    '401 %s → renova pelo cookie e repete com o access novo',
    async (code) => {
      useAuthStore.getState().setAccessToken('at-1', 900)
      const { seen } = adapterWith([401, code], 'token', 'ok')
      const response = await api.get('/me')
      expect(response.data).toEqual({ ok: true })
      expect(seen.map((call) => call.url)).toEqual([
        '/me',
        '/auth/refresh',
        '/me',
      ])
      expect(seen[1]?.auth).toBeUndefined()
      expect(seen[2]?.auth).toBe('Bearer at-new')
      expect(useAuthStore.getState().accessToken).toBe('at-new')
    },
  )

  it('pedidos que falham juntos dividem um refresh só (single-flight)', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith(
      [401, 'invalid_token'],
      [401, 'invalid_token'],
      'token',
      'ok',
      'ok',
    )
    await Promise.all([api.get('/me'), api.get('/auth/sessions')])
    expect(seen.filter((call) => call.url === '/auth/refresh')).toHaveLength(1)
  })

  it('access perto de vencer → renova antes de mandar', async () => {
    useAuthStore.getState().setAccessToken('at-1', 10)
    const { seen } = adapterWith('token', 'ok')
    await api.get('/me')
    expect(seen.map((call) => call.url)).toEqual(['/auth/refresh', '/me'])
    expect(seen[1]?.auth).toBe('Bearer at-new')
  })

  it('refresh recusado → esquece o access e avisa que a sessão acabou', async () => {
    const handler = vi.fn()
    setSessionEndedHandler(handler)
    useAuthStore.getState().setAccessToken('at-1', 900)
    adapterWith([401, 'invalid_token'], [401, 'refresh_reuse'])
    await expect(api.get('/me')).rejects.toBeInstanceOf(AxiosError)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(handler).toHaveBeenCalledWith('invalid_token')
  })

  it('401 session_revoked → avisa, sem renovar', async () => {
    const handler = vi.fn()
    setSessionEndedHandler(handler)
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith([401, 'session_revoked'])
    await expect(api.get('/me')).rejects.toBeInstanceOf(AxiosError)
    expect(handler).toHaveBeenCalledWith('session_revoked')
    expect(seen).toHaveLength(1)
  })

  it('não repete duas vezes; outros erros seguem como vieram', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith([401, 'invalid_token'], 'token', [
      401,
      'invalid_token',
    ])
    await expect(api.get('/me')).rejects.toBeInstanceOf(AxiosError)
    expect(seen).toHaveLength(3)

    adapterWith([403, 'forbidden'])
    await expect(api.get('/me')).rejects.toBeInstanceOf(AxiosError)
  })
})

describe('ensureAccessToken / refreshAccessToken', () => {
  it('access válido em memória → sem refresh', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { seen } = adapterWith()
    expect(await ensureAccessToken()).toBe('at-1')
    expect(seen).toHaveLength(0)
  })

  it('sem access → renova pelo cookie, com corpo JSON vazio', async () => {
    const { adapter } = adapterWith('token')
    expect(await ensureAccessToken()).toBe('at-new')
    const config = adapter.mock.calls[0]![0]
    expect(config.url).toBe('/auth/refresh')
    expect(config.data).toBe('{}')
    expect(config.headers.get('Content-Type')).toContain('application/json')
  })

  it('sem sessão (401) → null', async () => {
    adapterWith([401, 'invalid_token'])
    expect(await refreshAccessToken()).toBeNull()
  })

  it('API fora (5xx) → erro sobe e o access fica', async () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    adapterWith([503, 'unavailable'])
    await expect(refreshAccessToken()).rejects.toBeInstanceOf(AxiosError)
    expect(useAuthStore.getState().accessToken).toBe('at-1')
  })
})
