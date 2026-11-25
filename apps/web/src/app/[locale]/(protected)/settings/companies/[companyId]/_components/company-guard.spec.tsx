import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getCurrentUser } from '@/services/session.service'
import { renderWithProviders } from '@/testing/providers'

import { CompanyGuard } from './company-guard'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
// no Next, notFound() interrompe a renderização; aqui só registra a chamada
const notFound = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ notFound }))
const session = vi.mocked(getCurrentUser)

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [
    {
      companyId: 'c1',
      name: 'Capricorn Labs',
      role: 'owner' as const,
      projectIds: [],
    },
  ],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

describe('CompanyGuard', () => {
  beforeEach(() => {
    session.mockReset()
    notFound.mockClear()
  })

  it('empresa da pessoa → mostra a tela', async () => {
    session.mockResolvedValue(me)
    renderWithProviders(
      <CompanyGuard companyId="c1">tela da empresa</CompanyGuard>,
    )
    expect(await screen.findByText('tela da empresa')).toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('empresa que não está no /me → 404 (como a API)', async () => {
    session.mockResolvedValue(me)
    renderWithProviders(
      <CompanyGuard companyId="c2">tela da empresa</CompanyGuard>,
    )
    await vi.waitFor(() => expect(notFound).toHaveBeenCalled())
  })
})
