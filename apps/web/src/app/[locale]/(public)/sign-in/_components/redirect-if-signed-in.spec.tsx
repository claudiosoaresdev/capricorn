import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getCurrentUser } from '@/services/session.service'
import { renderWithProviders } from '@/testing/providers'

import { RedirectIfSignedIn } from './redirect-if-signed-in'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }))
const session = vi.mocked(getCurrentUser)

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

describe('RedirectIfSignedIn', () => {
  beforeEach(() => {
    session.mockReset()
    router.replace.mockReset()
    window.history.replaceState(null, '', '/sign-in')
  })

  it('com sessão → início', async () => {
    session.mockResolvedValue(me)
    renderWithProviders(<RedirectIfSignedIn />)
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
  })

  it('com sessão e next válido → o next', async () => {
    window.history.replaceState(null, '', '/sign-in?next=%2Fsettings%2Fdevices')
    session.mockResolvedValue(me)
    renderWithProviders(<RedirectIfSignedIn />)
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/settings/devices'),
    )
  })

  it('sem sessão → fica', async () => {
    session.mockResolvedValue(null)
    renderWithProviders(<RedirectIfSignedIn />)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(router.replace).not.toHaveBeenCalled()
  })
})
