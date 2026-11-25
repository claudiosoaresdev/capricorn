import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { fetchMe } from '@/lib/api/me'
import { renderWithProviders } from '@/testing/providers'

import { UserMenu } from './user-menu'

vi.mock('@/lib/api/me', () => ({ fetchMe: vi.fn() }))
vi.mock('next-auth/react', () => ({ signOut: vi.fn() }))
vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const get = vi.mocked(fetchMe)
const post = vi.mocked(api.post)

const me = {
  user: { id: 'u1', name: 'Ana Lima', email: 'ana@x.dev', emailVerified: true },
  companies: [],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

function openMenu() {
  const trigger = screen.getByRole('button', { name: 'Menu da conta' })
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
}

describe('UserMenu', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    router.replace.mockReset()
  })

  it('mostra nome e e-mail da sessão', async () => {
    get.mockResolvedValueOnce(me)
    renderWithProviders(<UserMenu />)
    expect(await screen.findByText('Ana Lima')).toBeDefined()
    expect(screen.getByText('ana@x.dev')).toBeDefined()
  })

  it('"Sair" encerra a sessão e vai ao login', async () => {
    get.mockResolvedValueOnce(me)
    post.mockResolvedValueOnce({ status: 204 })
    renderWithProviders(<UserMenu />)
    await screen.findByText('Ana Lima')

    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sair' }))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'))
    expect(post).toHaveBeenCalledWith('/auth/logout')
  })
})
