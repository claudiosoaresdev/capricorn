import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { listTeams } from '@/services/agents.service'
import { listPlans } from '@/services/plans.service'
import { planView } from '@/testing/plan-fixtures'
import { projectItem } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { capriCard } from '@/testing/team-fixtures'

import { ProjectNav } from './project-nav'

let pathname = '/'
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/hooks/use-current-company', () => ({ useCurrentCompany: vi.fn() }))
vi.mock('@/hooks/use-current-project', () => ({ useCurrentProject: vi.fn() }))
vi.mock('@/services/agents.service', () => ({ listTeams: vi.fn() }))
vi.mock('@/services/plans.service', () => ({ listPlans: vi.fn() }))
// jsdom não tem matchMedia (o SidebarProvider pergunta se é celular)
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))

const company = {
  companyId: 'c1',
  name: 'Capricorn Labs',
  role: 'owner' as const,
  projectIds: [],
}
const project = projectItem()

function renderNav(onNavigate = vi.fn()) {
  renderWithProviders(
    <SidebarProvider>
      <ProjectNav onNavigate={onNavigate} />
    </SidebarProvider>,
  )
  return { onNavigate }
}

describe('ProjectNav', () => {
  beforeEach(() => {
    pathname = '/'
    vi.mocked(useCurrentCompany).mockReturnValue({
      company,
      companies: [company],
      isLoading: false,
    } as never)
    vi.mocked(useCurrentProject).mockReturnValue({
      project,
      isPending: false,
      select: vi.fn(),
    })
    vi.mocked(listTeams).mockResolvedValue({ capri: capriCard, teams: [] })
    vi.mocked(listPlans).mockResolvedValue([])
  })

  it('"Planos" leva ao chat da Capri na aba Plano, com "{n} trabalhando"', async () => {
    vi.mocked(listPlans).mockResolvedValue([
      planView({ id: 'a', status: 'running' }),
      planView({ id: 'b', status: 'paused' }),
      planView({ id: 'c', status: 'no_credit' }),
      planView({ id: 'd', status: 'completed' }),
      planView({ id: 'e', status: 'awaiting_start' }),
    ])
    const { onNavigate } = renderNav()
    const link = await screen.findByRole('link', { name: /Planos/ })
    expect(screen.getByText('Neste projeto')).toBeDefined()
    expect(link.getAttribute('href')).toBe('/projects/p1/agents/capri?tab=plan')
    expect(await screen.findByText('3 trabalhando')).toBeDefined()
    expect(link.getAttribute('aria-current')).toBeNull()
    fireEvent.click(link)
    expect(onNavigate).toHaveBeenCalled()
    expect(listPlans).toHaveBeenCalledWith('c1', 'p1')
  })

  it('no chat da Capri o item fica marcado; sem plano trabalhando, sem selo', async () => {
    pathname = '/projects/p1/agents/capri'
    renderNav()
    const link = await screen.findByRole('link', { name: 'Planos' })
    expect(link.getAttribute('aria-current')).toBe('page')
    await waitFor(() => expect(listPlans).toHaveBeenCalled())
    expect(screen.queryByText(/trabalhando/)).toBeNull()
  })

  it('"Feed" leva ao feed do projeto e fica marcado nele', async () => {
    pathname = '/projects/p1/feed'
    const { onNavigate } = renderNav()
    const feed = await screen.findByRole('link', { name: 'Feed' })
    expect(feed.getAttribute('href')).toBe('/projects/p1/feed')
    expect(feed.getAttribute('aria-current')).toBe('page')
    const plans = await screen.findByRole('link', { name: 'Planos' })
    expect(plans.getAttribute('aria-current')).toBeNull()
    fireEvent.click(feed)
    expect(onNavigate).toHaveBeenCalled()
  })

  it('sem a Capri: só o Feed; sem projeto: nada', async () => {
    vi.mocked(listTeams).mockResolvedValue({ capri: null, teams: [] })
    const { unmount } = renderWithProviders(
      <SidebarProvider>
        <ProjectNav />
      </SidebarProvider>,
    )
    await waitFor(() => expect(listTeams).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: 'Feed' })).toBeDefined()
    expect(screen.queryByText('Planos')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Feed' }).getAttribute('aria-current'),
    ).toBeNull()
    unmount()
    vi.mocked(useCurrentProject).mockReturnValue({
      project: null,
      isPending: false,
      select: vi.fn(),
    })
    vi.mocked(useCurrentCompany).mockReturnValue({
      company: null,
      companies: [],
      isLoading: false,
    } as never)
    renderNav()
    expect(screen.queryByText('Planos')).toBeNull()
    expect(screen.queryByText('Feed')).toBeNull()
  })
})
