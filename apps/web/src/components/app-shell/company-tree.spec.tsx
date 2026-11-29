import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { api } from '@/lib/api/client'
import type { CompanyRole, Me, Team } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { renderWithProviders } from '@/testing/providers'

import { CompanyTree } from './company-tree'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
const get = vi.mocked(api.get)
const session = vi.mocked(getCurrentUser)

const teams: Team[] = [
  {
    id: 't1',
    sector: 'marketing',
    label: 'Marketing',
    squads: [
      {
        id: 's1',
        name: 'Squad Lançamentos',
        leader: { id: 'a9', name: 'Vera', rank: 'elite' },
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: '2026-10-12T12:00:00.000Z',
        agents: [
          {
            id: 'a9',
            name: 'Vera',
            rank: 'elite',
            iconFace: 1,
            iconScheme: 'b',
            roleTitle: 'Estrategista de campanha',
            canLeadSquad: false,
            hiredAt: '2026-10-01T15:00:00.000Z',
            status: 'idle',
          },
          {
            id: 'a 2',
            name: 'Iara',
            rank: 'recruit',
            iconFace: 3,
            iconScheme: 'a',
            roleTitle: null,
            canLeadSquad: false,
            hiredAt: '2026-10-01T15:00:00.000Z',
            status: 'idle',
          },
        ],
      },
    ],
  },
  { id: 't2', sector: 'product', label: 'Produto', squads: [] },
]

const me = (role: CompanyRole): Me => ({
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [
    { companyId: 'c1', name: 'Capricorn Labs', role, projectIds: [] },
  ],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
})

function renderTree(role: CompanyRole = 'owner') {
  session.mockResolvedValue(me(role))
  return renderWithProviders(
    <SidebarProvider>
      <CompanyTree />
    </SidebarProvider>,
  )
}

describe('CompanyTree', () => {
  beforeEach(() => {
    get.mockReset()
    session.mockReset()
    useCompanyStore.setState({ lastCompanyId: null })
  })

  it('company tree renders teams, squads and agents linking to /agents/:id', async () => {
    get.mockResolvedValue({ data: { teams } })
    renderTree()

    const tree = await screen.findByRole('navigation', { name: 'Empresa' })
    expect(await within(tree).findByText('Marketing')).toBeDefined()
    expect(within(tree).getByText('Produto')).toBeDefined()
    expect(get).toHaveBeenCalledWith('/companies/c1/teams')

    const squad = within(tree).getByRole('link', { name: /Squad Lançamentos/ })
    expect(squad.getAttribute('href')).toBe('/teams?squad=s1')
    fireEvent.click(
      within(tree).getByRole('button', {
        name: 'Mostrar agentes do Squad Lançamentos',
      }),
    )
    const vera = await within(tree).findByRole('link', { name: /Vera/ })
    expect(vera.getAttribute('href')).toBe('/agents/a9')
    expect(vera.textContent).toContain('Elite')
    const iara = within(tree).getByRole('link', { name: /Iara/ })
    expect(iara.getAttribute('href')).toBe('/agents/a%202')
    expect(iara.textContent).toContain('Recruta')

    const hire = within(tree).getByRole('link', { name: 'Contratar agente' })
    expect(hire.getAttribute('href')).toBe('/agents/hire')
  })

  it('sem equipes ou com falha: avisa', async () => {
    get.mockResolvedValueOnce({ data: { teams: [] } })
    renderTree()
    expect(await screen.findByText('Nenhuma equipe ainda.')).toBeDefined()
  })

  it('falha ao carregar as equipes', async () => {
    get.mockRejectedValueOnce(new Error('x'))
    renderTree()
    expect(
      await screen.findByText('Não deu para carregar as equipes.'),
    ).toBeDefined()
  })

  it('sem empresa não mostra nada', async () => {
    session.mockResolvedValue({ ...me('owner'), companies: [] })
    renderWithProviders(
      <SidebarProvider>
        <CompanyTree />
      </SidebarProvider>,
    )
    await waitFor(() => expect(session).toHaveBeenCalled())
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
