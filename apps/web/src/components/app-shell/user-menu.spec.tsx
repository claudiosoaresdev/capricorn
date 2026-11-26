import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { api } from '@/lib/api/client'
import { getCurrentUser } from '@/services/session.service'
import { renderWithProviders } from '@/testing/providers'

import { UserMenu } from './user-menu'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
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
// jsdom não tem matchMedia; o SidebarProvider pergunta se é celular
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
const get = vi.mocked(getCurrentUser)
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

/** No app o menu fica no Sidebar (precisa do SidebarProvider). */
function renderUserMenu() {
  return renderWithProviders(
    <SidebarProvider>
      <UserMenu />
    </SidebarProvider>,
  )
}

describe('UserMenu', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    router.replace.mockReset()
  })

  it('mostra nome e e-mail da sessão', async () => {
    get.mockResolvedValueOnce(me)
    renderUserMenu()
    expect(await screen.findByText('Ana Lima')).toBeDefined()
    expect(screen.getByText('ana@x.dev')).toBeDefined()
  })

  it('"Sair" encerra a sessão e vai ao login', async () => {
    get.mockResolvedValueOnce(me)
    post.mockResolvedValueOnce({ status: 204 })
    renderUserMenu()
    await screen.findByText('Ana Lima')

    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sair' }))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'))
    expect(post).toHaveBeenCalledWith('/auth/logout')
  })
})
