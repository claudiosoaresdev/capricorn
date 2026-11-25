import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api, sessionApi, setSessionEndedHandler } from './client'

function failWith(status: number, headers: Record<string, string> = {}) {
  return vi.fn(async (config) => {
    throw new AxiosError('falhou', undefined, config, undefined, {
      status,
      statusText: '',
      headers: new AxiosHeaders(headers),
      config,
      data: { code: 'x' },
    })
  })
}

afterEach(() => setSessionEndedHandler(null))

describe('cliente da API', () => {
  it('BFF em /api/backend e sessão em /api/session', () => {
    expect(api.defaults.baseURL).toBe('/api/backend')
    expect(sessionApi.defaults.baseURL).toBe('/api/session')
  })

  it.each([
    ['api', api],
    ['sessionApi', sessionApi],
  ])(
    '%s: 401 com x-session-ended avisa o handler com o código',
    async (_, client) => {
      const handler = vi.fn()
      setSessionEndedHandler(handler)

      await expect(
        client.get('/x', {
          adapter: failWith(401, { 'x-session-ended': 'refresh_reuse' }),
        }),
      ).rejects.toBeInstanceOf(AxiosError)

      expect(handler).toHaveBeenCalledWith('refresh_reuse')
    },
  )

  it('401 sem o cabeçalho (ex.: link inválido) não avisa', async () => {
    const handler = vi.fn()
    setSessionEndedHandler(handler)
    await expect(
      api.post('/auth/verify-email', {}, { adapter: failWith(401) }),
    ).rejects.toBeInstanceOf(AxiosError)
    expect(handler).not.toHaveBeenCalled()
  })

  it('não manda Authorization (o token fica no cookie httpOnly)', async () => {
    const adapter = vi.fn(async (config) => ({
      data: {},
      status: 200,
      statusText: '',
      headers: {},
      config,
    }))
    await api.get('/me', { adapter })
    expect(adapter.mock.calls[0]![0].headers.has('Authorization')).toBe(false)
  })
})
