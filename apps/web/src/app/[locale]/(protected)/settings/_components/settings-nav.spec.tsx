import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import type { CompanyMembership } from '@/lib/api/types'
import { renderWithProviders } from '@/testing/providers'

import { SettingsNav } from './settings-nav'

let pathname = '/settings/profile'
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
let company: CompanyMembership | null = null
vi.mock('@/hooks/use-current-company', () => ({
  useCurrentCompany: () => ({
    company,
    companies: company ? [company] : [],
    isLoading: false,
  }),
}))
// jsdom não tem matchMedia; o SidebarMenuButton lê o useSidebar()
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))

function renderNav() {
  return renderWithProviders(
    <SidebarProvider>
      <SettingsNav />
    </SidebarProvider>,
  )
}

describe('SettingsNav', () => {
  beforeEach(() => {
    pathname = '/settings/profile'
    company = null
  })

  it('menu do Sidebar: grupo "Conta" com os itens e a página atual marcada', () => {
    renderNav()
    const nav = screen.getByRole('navigation', { name: 'Configurações' })
    const menu = within(nav).getByTestId('settings-nav-menu')
    expect(menu.querySelector('[data-slot="sidebar-group"]')).not.toBeNull()
    expect(within(menu).getByText('Conta')).toBeDefined()

    const profile = within(menu).getByRole('link', { name: 'Perfil' })
    expect(profile.getAttribute('href')).toBe('/settings/profile')
    expect(profile.getAttribute('aria-current')).toBe('page')
    expect(profile.getAttribute('data-active')).toBe('true')

    const devices = within(menu).getByRole('link', { name: 'Aparelhos' })
    expect(devices.getAttribute('aria-current')).toBeNull()
    expect(devices.getAttribute('data-active')).toBe('false')
    expect(within(menu).getByRole('link', { name: 'Segurança' })).toBeDefined()
    expect(within(menu).queryByRole('link', { name: 'Pessoas' })).toBeNull()
  })

  it('com empresa em uso: grupo com o nome dela, Pessoas e Permissões', () => {
    company = {
      companyId: 'c1',
      name: 'Capricorn Labs',
      role: 'owner',
      projectIds: [],
    }
    pathname = '/settings/companies/c1/people'
    renderNav()
    const menu = screen.getByTestId('settings-nav-menu')
    expect(within(menu).getByText('Capricorn Labs')).toBeDefined()
    const people = within(menu).getByRole('link', { name: 'Pessoas' })
    expect(people.getAttribute('aria-current')).toBe('page')
    expect(
      within(menu).getByRole('link', { name: 'Permissões dos agentes' }),
    ).toBeDefined()
    expect(
      within(menu)
        .getByRole('link', { name: 'Perfil' })
        .getAttribute('aria-current'),
    ).toBeNull()
  })

  it('linha de abas: os mesmos links como abas, a atual selecionada', () => {
    company = {
      companyId: 'c1',
      name: 'Capricorn Labs',
      role: 'owner',
      projectIds: [],
    }
    pathname = '/settings/security'
    renderNav()
    const tabs = screen.getByTestId('settings-nav-tabs')
    const list = within(tabs).getByRole('tablist')
    const all = within(list).getAllByRole('tab')
    expect(all.map((tab) => tab.textContent)).toEqual([
      'Perfil',
      'Aparelhos',
      'Segurança',
      'Pessoas',
      'Permissões dos agentes',
    ])
    const security = within(list).getByRole('tab', { name: 'Segurança' })
    expect(security.tagName).toBe('A')
    expect(security.getAttribute('href')).toBe('/settings/security')
    expect(security.getAttribute('aria-selected')).toBe('true')
    expect(security.getAttribute('aria-current')).toBe('page')
    // links de página: sem painel nem type=button
    expect(security.getAttribute('aria-controls')).toBeNull()
    expect(security.getAttribute('type')).toBeNull()
    expect(
      within(list)
        .getByRole('tab', { name: 'Perfil' })
        .getAttribute('aria-selected'),
    ).toBe('false')
  })
})
