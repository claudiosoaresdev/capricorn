import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { renderWithProviders } from '@/testing/providers'

import { AccountSummary } from './account-summary'

vi.mock('@/lib/api/client', () => ({ sessionApi: { get: vi.fn() } }))
const get = vi.mocked(sessionApi.get)

const me = {
  user: { id: 'u1', name: 'Ana Lima', email: 'ana@x.dev', emailVerified: true },
  companies: [],
}

describe('AccountSummary', () => {
  beforeEach(() => get.mockReset())

  it('mostra o nome da sessão', async () => {
    get.mockResolvedValueOnce({ data: me })
    renderWithProviders(<AccountSummary />)
    expect(await screen.findByText('Olá, Ana Lima')).toBeDefined()
  })
})
