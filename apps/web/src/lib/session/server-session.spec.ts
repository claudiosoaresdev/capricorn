// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockApiFetch, sentToApi } from '@/testing/route'

import { getServerSession } from './server-session'

const cookieValues = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieValues.has(name) ? { value: cookieValues.get(name)! } : undefined,
  }),
  headers: async () => new Headers({ 'user-agent': 'UA/1' }),
}))

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [],
}
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
  cookieValues.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('getServerSession', () => {
  it('sem cookies: sem sessão, sem chamar a API', async () => {
    await expect(getServerSession()).resolves.toEqual({
      status: 'unauthenticated',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('só o refresh (o proxy não conseguiu renovar: API fora) → indisponível', async () => {
    cookieValues.set('cap_rt', 'rt-1')
    await expect(getServerSession()).resolves.toEqual({
      status: 'unavailable',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('GET /me com o bearer do cookie', async () => {
    cookieValues.set('cap_at', 'at-1')
    fetchMock.mockResolvedValueOnce(Response.json(me))
    await expect(getServerSession()).resolves.toEqual({
      status: 'authenticated',
      me,
    })
    expect(sentToApi(fetchMock).headers.get('authorization')).toBe(
      'Bearer at-1',
    )
  })

  it('401 → sem sessão, com o motivo da API', async () => {
    cookieValues.set('cap_at', 'at-1')
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'session_revoked' }, { status: 401 }),
    )
    await expect(getServerSession()).resolves.toEqual({
      status: 'unauthenticated',
      reason: 'session_revoked',
    })
  })

  it('API fora do ar ou 5xx → indisponível', async () => {
    cookieValues.set('cap_at', 'at-1')
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(getServerSession()).resolves.toEqual({
      status: 'unavailable',
    })
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }))
    await expect(getServerSession()).resolves.toEqual({
      status: 'unavailable',
    })
  })
})
