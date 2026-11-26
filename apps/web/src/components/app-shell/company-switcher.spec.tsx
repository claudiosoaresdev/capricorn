import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import type { CompanyRole, Me } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { renderWithProviders } from '@/testing/providers'

import { CompanySwitcher } from './company-switcher'

const nav = vi.hoisted(() => ({
  pathname: '/',
  params: {} as Record<string, string>,
  push: vi.fn(),
}))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => nav.params }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
// jsdom não tem matchMedia; o SidebarProvider pergunta se é celular
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
const get = vi.mocked(getCurrentUser)

const me = (
  companies: { companyId: string; name: string; role: string }[],
): Me => ({
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: companies.map((c) => ({
    ...c,
    role: c.role as CompanyRole,
    projectIds: [],
  })),
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
})
const two = [
  { companyId: 'c1', name: 'Capricorn Labs', role: 'owner' },
  { companyId: 'c2', name: 'Acme', role: 'member' },
]

function openMenu() {
  fireEvent.pointerDown(
    screen.getByRole('button', { name: /Trocar de empresa/ }),
    { button: 0, ctrlKey: false },
  )
}

/** No app o menu fica no Sidebar (precisa do SidebarProvider). */
function renderCompanySwitcher() {
  return renderWithProviders(
    <SidebarProvider>
      <CompanySwitcher />
    </SidebarProvider>,
  )
}

describe('CompanySwitcher', () => {
  beforeEach(() => {
    get.mockReset()
    nav.push.mockReset()
    nav.pathname = '/'
    nav.params = {}
    useCompanyStore.setState({ lastCompanyId: null })
  })

  it('mostra a empresa atual com o papel e lista as outras', async () => {
    get.mockResolvedValueOnce(me(two))
    renderCompanySwitcher()

    expect(await screen.findByText('Capricorn Labs')).toBeDefined()
    expect(screen.getByText('Dono')).toBeDefined()

    openMenu()
    expect(
      await screen.findByRole('menuitemradio', { name: /Acme/ }),
    ).toBeDefined()
    expect(
      screen.getByRole('menuitem', { name: 'Pessoas' }).getAttribute('href'),
    ).toBe('/settings/companies/c1/people')
    expect(
      screen
        .getByRole('menuitem', { name: 'Criar empresa' })
        .getAttribute('href'),
    ).toBe('/companies/new')
  })

  it('trocar numa tela de empresa leva à mesma tela da outra', async () => {
    nav.pathname = '/settings/companies/c1/permissions'
    nav.params = { companyId: 'c1' }
    get.mockResolvedValueOnce(me(two))
    renderCompanySwitcher()
    await screen.findByText('Capricorn Labs')

    const stored: (string | null)[] = []
    const unsubscribe = useCompanyStore.subscribe((state) =>
      stored.push(state.lastCompanyId),
    )
    openMenu()
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Acme/ }))
    unsubscribe()

    expect(nav.push).toHaveBeenCalledWith('/settings/companies/c2/permissions')
    // a URL nova (c2) é que passa a valer como a última escolhida: o clique
    // não grava antes (gravar e a URL ainda em c1 desfazer era um vaivém)
    expect(stored).not.toContain('c2')
  })

  it('fora das telas de empresa só guarda a escolha', async () => {
    get.mockResolvedValueOnce(me(two))
    renderCompanySwitcher()
    await screen.findByText('Capricorn Labs')

    openMenu()
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Acme/ }))

    expect(nav.push).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByText('Acme')).toBeDefined())
    expect(useCompanyStore.getState().lastCompanyId).toBe('c2')
  })

  it('sem empresa: "Criar sua primeira empresa"', async () => {
    get.mockResolvedValueOnce(me([]))
    renderCompanySwitcher()
    expect(await screen.findByText('Nenhuma empresa')).toBeDefined()

    openMenu()
    expect(
      (
        await screen.findByRole('menuitem', {
          name: 'Criar sua primeira empresa',
        })
      ).getAttribute('href'),
    ).toBe('/companies/new')
    expect(screen.queryByRole('menuitem', { name: 'Pessoas' })).toBeNull()
  })
})
