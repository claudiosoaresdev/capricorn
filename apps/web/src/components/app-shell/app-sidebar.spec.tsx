import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { renderWithProviders } from '@/testing/providers'

import { AppSidebar } from './app-sidebar'

let pathname = '/'
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('./company-switcher', () => ({
  CompanySwitcher: () => <div>empresa</div>,
}))
vi.mock('./user-menu', () => ({ UserMenu: () => <div>conta</div> }))
// jsdom não tem matchMedia; aqui é sempre computador (barra fixa)
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))

function renderSidebar() {
  return renderWithProviders(
    <SidebarProvider>
      <AppSidebar />
    </SidebarProvider>,
  )
}

describe('AppSidebar', () => {
  beforeEach(() => {
    pathname = '/'
  })

  it('monta o Sidebar do shadcn com marca, empresa, navegação e conta', () => {
    const { container } = renderSidebar()
    expect(container.querySelector('[data-slot="sidebar"]')).not.toBeNull()
    expect(screen.getByText('CAPRICORN')).toBeDefined()
    expect(screen.getByText('empresa')).toBeDefined()
    expect(screen.getByText('conta')).toBeDefined()
    expect(screen.getByRole('navigation')).toBeDefined()
  })

  it('marca o item da rota atual', () => {
    pathname = '/settings/security'
    renderSidebar()
    const links = screen.getAllByRole('link')
    const current = links.filter(
      (link) => link.getAttribute('aria-current') === 'page',
    )
    expect(current).toHaveLength(1)
    expect(current[0]?.getAttribute('href')).toBe('/settings/profile')
    expect(current[0]?.getAttribute('data-active')).toBe('true')
  })
})
