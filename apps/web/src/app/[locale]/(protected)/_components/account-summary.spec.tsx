import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe } from '@/lib/api/me'
import { renderWithProviders } from '@/testing/providers'

import { AccountSummary } from './account-summary'
vi.mock('@/lib/api/me', () => ({ fetchMe: vi.fn() }))

const get = vi.mocked(fetchMe)

const me = {
  user: { id: 'u1', name: 'Ana Lima', email: 'ana@x.dev', emailVerified: true },
  companies: [],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

describe('AccountSummary', () => {
  beforeEach(() => get.mockReset())

  it('mostra o nome da sessão', async () => {
    get.mockResolvedValueOnce(me)
    renderWithProviders(<AccountSummary />)
    expect(await screen.findByText('Olá, Ana Lima')).toBeDefined()
  })
})
