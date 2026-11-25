import { beforeEach, describe, expect, it, vi } from 'vitest'

import { accessToken } from './access-token'
import { api } from './client'
import { fetchMe } from './me'

vi.mock('./access-token', () => ({ accessToken: vi.fn() }))
vi.mock('./client', () => ({ api: { get: vi.fn() } }))
const token = vi.mocked(accessToken)
const get = vi.mocked(api.get)

describe('fetchMe', () => {
  beforeEach(() => {
    token.mockReset()
    get.mockReset()
  })

  it('sem sessão → null, sem chamar a API', async () => {
    token.mockResolvedValue(null)
    expect(await fetchMe()).toBeNull()
    expect(get).not.toHaveBeenCalled()
  })

  it('com sessão → GET /me', async () => {
    token.mockResolvedValue('at-1')
    get.mockResolvedValue({ data: { user: { id: 'u1' } } })
    expect(await fetchMe()).toEqual({ user: { id: 'u1' } })
    expect(get).toHaveBeenCalledWith('/me')
  })
})
