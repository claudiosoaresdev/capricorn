import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getServerSession,
  type ServerSession,
} from '@/lib/session/server-session'

import CompanyLayout from './layout'

vi.mock('@/lib/session/server-session', () => ({ getServerSession: vi.fn() }))
vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
const session = vi.mocked(getServerSession)

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [
    { companyId: 'c1', name: 'Capricorn Labs', role: 'owner', projectIds: [] },
  ],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
} as const

function render(companyId: string) {
  return CompanyLayout({
    children: 'tela da empresa',
    params: Promise.resolve({ locale: 'pt-BR', companyId }),
  } as Parameters<typeof CompanyLayout>[0])
}

describe('CompanyLayout', () => {
  beforeEach(() => session.mockReset())

  it('empresa da pessoa → mostra a tela', async () => {
    session.mockResolvedValue({
      status: 'authenticated',
      me,
    } as unknown as ServerSession)
    await expect(render('c1')).resolves.toBe('tela da empresa')
  })

  it('empresa que não está no /me → 404 (como a API)', async () => {
    session.mockResolvedValue({
      status: 'authenticated',
      me,
    } as unknown as ServerSession)
    await expect(render('c2')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('locale inválido → 404', async () => {
    await expect(
      CompanyLayout({
        children: null,
        params: Promise.resolve({ locale: 'fr', companyId: 'c1' }),
      } as Parameters<typeof CompanyLayout>[0]),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(session).not.toHaveBeenCalled()
  })
})
