import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getCurrentUser } from '@/services/session.service'
import { renderWithProviders } from '@/testing/providers'

import { AccountSummary } from './account-summary'
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))

const get = vi.mocked(getCurrentUser)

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

  it('carregando: esqueleto com o aviso para leitor de tela', () => {
    get.mockReturnValueOnce(new Promise(() => {}))
    const { container } = renderWithProviders(<AccountSummary />)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull()
    expect(screen.getByText('Carregando sua conta…')).toBeDefined()
  })
})
