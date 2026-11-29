import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { listApprovals } from '@/services/approvals.service'
import { getCurrentUser } from '@/services/session.service'
import { getSpending } from '@/services/spending.service'
import { sessionAs } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { spendingSquad, spendingView } from '@/testing/spending-fixtures'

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
vi.mock('./project-switcher', () => ({
  ProjectSwitcher: ({ onOpenFolder }: { onOpenFolder: () => void }) => (
    <button type="button" onClick={onOpenFolder}>
      abrir pasta
    </button>
  ),
}))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/approvals.service', () => ({ listApprovals: vi.fn() }))
vi.mock('@/services/spending.service', () => ({ getSpending: vi.fn() }))
vi.mock('./user-menu', () => ({ UserMenu: () => <div>conta</div> }))
vi.mock('./project-nav', () => ({
  ProjectNav: ({ onNavigate }: { onNavigate: () => void }) => (
    <button type="button" onClick={onNavigate}>
      neste projeto
    </button>
  ),
}))
vi.mock('./company-tree', () => ({
  CompanyTree: ({ onNavigate }: { onNavigate: () => void }) => (
    <button type="button" onClick={onNavigate}>
      árvore da empresa
    </button>
  ),
}))
// jsdom não tem matchMedia; computador (barra fixa) salvo quando o teste muda
const device = vi.hoisted(() => ({ mobile: false }))
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => device.mobile }))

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
    device.mobile = false
    vi.mocked(getCurrentUser).mockResolvedValue(sessionAs('owner'))
    vi.mocked(listApprovals).mockResolvedValue({ items: [], pendingCount: 0 })
    vi.mocked(getSpending).mockResolvedValue(
      spendingView({ squads: [spendingSquad({ state: 'ok' })] }),
    )
  })

  it('monta o Sidebar do shadcn com marca, empresa, navegação e conta', () => {
    const { container } = renderSidebar()
    expect(container.querySelector('[data-slot="sidebar"]')).not.toBeNull()
    expect(screen.getByText('CAPRICORN')).toBeDefined()
    expect(screen.getByText('empresa')).toBeDefined()
    expect(screen.getByRole('button', { name: 'abrir pasta' })).toBeDefined()
    expect(screen.getByText('conta')).toBeDefined()
    expect(screen.getByText('árvore da empresa')).toBeDefined()
    expect(screen.getByText('neste projeto')).toBeDefined()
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

  it('no computador, navegar não mexe na barra', () => {
    renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: 'árvore da empresa' }))
    expect(screen.getByText('conta')).toBeDefined()
  })

  it('no celular, navegar pela árvore fecha a gaveta', async () => {
    device.mobile = true
    renderWithProviders(
      <SidebarProvider>
        <SidebarTrigger label="menu" />
        <AppSidebar />
      </SidebarProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'menu' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'árvore da empresa' }),
    )
    await waitFor(() => expect(screen.queryByText('conta')).toBeNull())
  })

  it('barra lateral mostra o número de pendentes', async () => {
    vi.mocked(listApprovals).mockResolvedValue({ items: [], pendingCount: 3 })
    pathname = '/approvals'
    renderSidebar()
    const link = screen.getByRole('link', { name: /Sua vez/ })
    expect(link.getAttribute('href')).toBe('/approvals')
    expect(link.getAttribute('aria-current')).toBe('page')
    expect(
      await screen.findByText('3', {
        selector: '[data-slot="sidebar-menu-badge"] *',
      }),
    ).toBeDefined()
    expect(screen.getByText('3 pedidos esperando')).toBeDefined()
    expect(listApprovals).toHaveBeenCalledWith('c1', undefined)
  })

  it('sem pendentes o número some', async () => {
    renderSidebar()
    await waitFor(() => expect(listApprovals).toHaveBeenCalled())
    expect(
      document.querySelector('[data-slot="sidebar-menu-badge"]'),
    ).toBeNull()
  })

  it('item Equipes e squads leva ao organograma', () => {
    pathname = '/teams'
    renderSidebar()
    const link = screen.getByRole('link', { name: 'Equipes e squads' })
    expect(link.getAttribute('href')).toBe('/teams')
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('item Limites leva aos limites do mês, sem aviso com tudo em dia', async () => {
    pathname = '/limits'
    renderSidebar()
    const link = screen.getByRole('link', { name: 'Limites' })
    expect(link.getAttribute('href')).toBe('/limits')
    expect(link.getAttribute('aria-current')).toBe('page')
    await waitFor(() => expect(getSpending).toHaveBeenCalledWith('c1'))
    expect(screen.queryByText('Atenção')).toBeNull()
  })

  it('algum limite em 80%: Limites mostra Atenção', async () => {
    vi.mocked(getSpending).mockResolvedValue(spendingView())
    renderSidebar()
    const badge = await screen.findByText('Atenção')
    expect(
      badge.closest('[data-slot="sidebar-menu-badge"]')?.className,
    ).toContain('text-warn-text')
    expect(
      screen.getByRole('link', { name: /^Limites\s*·\s*Atenção$/ }),
    ).toBeDefined()
  })

  it('algum limite em 100%: Limites mostra Sem crédito', async () => {
    vi.mocked(getSpending).mockResolvedValue(
      spendingView({
        squads: [
          spendingSquad(),
          spendingSquad({ id: 's2', state: 'exhausted' }),
        ],
      }),
    )
    renderSidebar()
    const badge = await screen.findByText('Sem crédito')
    expect(
      badge.closest('[data-slot="sidebar-menu-badge"]')?.className,
    ).toContain('bg-danger')
    expect(screen.queryByText('Atenção')).toBeNull()
  })

  it('"Abrir pasta" do seletor de projeto chama onOpenFolder', () => {
    const onOpenFolder = vi.fn()
    renderWithProviders(
      <SidebarProvider>
        <AppSidebar onOpenFolder={onOpenFolder} />
      </SidebarProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'abrir pasta' }))
    expect(onOpenFolder).toHaveBeenCalledOnce()
  })

  it('no celular, "Abrir pasta" fecha a gaveta (sem janela ligada ainda)', async () => {
    device.mobile = true
    renderWithProviders(
      <SidebarProvider>
        <SidebarTrigger label="menu" />
        <AppSidebar />
      </SidebarProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'menu' }))
    fireEvent.click(await screen.findByRole('button', { name: 'abrir pasta' }))
    await waitFor(() => expect(screen.queryByText('conta')).toBeNull())
  })
})
