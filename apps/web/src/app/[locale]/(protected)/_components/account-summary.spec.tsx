import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { renderWithProviders } from '@/testing/providers'

import { AccountSummary } from './account-summary'

vi.mock('@/lib/api/client', () => ({
  sessionApi: { get: vi.fn(), post: vi.fn() },
}))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }))
const get = vi.mocked(sessionApi.get)
const post = vi.mocked(sessionApi.post)

const me = {
  user: { id: 'u1', name: 'Ana Lima', email: 'ana@x.dev', emailVerified: true },
  companies: [],
}

describe('AccountSummary', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    router.replace.mockReset()
  })

  it('mostra o nome da sessão', async () => {
    get.mockResolvedValueOnce({ data: me })
    renderWithProviders(<AccountSummary />)
    expect(await screen.findByText('Olá, Ana Lima')).toBeDefined()
  })

  it('"Sair" encerra a sessão e vai ao login', async () => {
    get.mockResolvedValueOnce({ data: me })
    post.mockResolvedValueOnce({ status: 204 })
    renderWithProviders(<AccountSummary />)

    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'))
    expect(post).toHaveBeenCalledWith('/logout')
  })
})
