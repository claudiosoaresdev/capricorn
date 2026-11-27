import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CompanyTree } from '@/components/app-shell/company-tree'
import { SidebarProvider } from '@/components/ui/sidebar'
import { api } from '@/lib/api/client'
import type { CompanyRole, HireDraw } from '@/lib/api/types'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { apiError } from '@/testing/api-error'
import {
  fullstack,
  hireDraw,
  marketingTeams,
  sessionAs,
  socialMedia,
  strategist,
} from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { HireView } from './hire-view'

const nav = vi.hoisted(() => ({ params: {} as Record<string, string> }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => nav.params }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/agents/hire',
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const session = vi.mocked(getCurrentUser)

const roles = [fullstack, strategist, socialMedia]
const draw = hireDraw
const teams = marketingTeams
const me = (role: CompanyRole) => sessionAs(role)

function mockApi(draws: HireDraw[] = [draw('Iara'), draw('Bento', 5)]) {
  get.mockImplementation(async (url: string) =>
    url.endsWith('/roles') ? { data: { roles } } : { data: { teams } },
  )
  const queue = [...draws]
  post.mockImplementation(async (url: string) => {
    if (url.endsWith('/hires/draw')) return { data: queue.shift() }
    if (url.endsWith('/agents')) {
      return { data: { agent: { id: 'a1', name: 'Bento', squadId: 's1' } } }
    }
    throw new Error(`inesperado: ${url}`)
  })
}

function renderHire(role: CompanyRole = 'owner') {
  session.mockResolvedValue(me(role))
  return renderWithProviders(<HireView />)
}

async function pickRole(sector: string, title: string) {
  fireEvent.mouseDown(
    await screen.findByRole('tab', { name: new RegExp(sector) }),
  )
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(title) }))
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
}

describe('HireView', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    session.mockReset()
    nav.params = {}
    useCompanyStore.setState({ lastCompanyId: null })
    vi.mocked(listProjects).mockResolvedValue([])
  })

  it('hire flow: picks role, redraws keeping role, hires into existing squad', async () => {
    mockApi()
    renderHire()

    expect(
      await screen.findByRole('heading', { name: 'Que função você precisa?' }),
    ).toBeDefined()
    await pickRole('Marketing', 'Estrategista de campanha')

    expect(
      await screen.findByRole('heading', { name: 'Conheça quem vai chegar' }),
    ).toBeDefined()
    expect(await screen.findByRole('heading', { name: /Iara/ })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Sortear de novo' }))
    expect(await screen.findByRole('heading', { name: /Bento/ })).toBeDefined()
    const draws = post.mock.calls.filter(([url]) => url.endsWith('/hires/draw'))
    expect(draws).toEqual([
      ['/companies/c1/hires/draw', { roleId: strategist.id }],
      ['/companies/c1/hires/draw', { roleId: strategist.id }],
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(
      await screen.findByRole('heading', {
        name: 'Em qual squad Bento entra?',
      }),
    ).toBeDefined()
    const squad = await screen.findByRole('radio', {
      name: /Squad Lançamentos/,
    })
    expect(squad.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Contratar Bento' }))

    expect(
      await screen.findByText(
        'Bento chegou ao Squad Lançamentos como Recruta.',
      ),
    ).toBeDefined()
    const { personality, iconFace, iconScheme } = draw('Bento', 5)
    expect(post).toHaveBeenLastCalledWith('/companies/c1/agents', {
      roleId: strategist.id,
      name: 'Bento',
      iconFace,
      iconScheme,
      personality,
      squad: { id: 's1' },
    })
    expect(
      screen
        .getByRole('link', { name: 'Conversar com Bento' })
        .getAttribute('href'),
    ).toBe('/agents/a1')
  })

  it('sector without squad shows "Criar squad e contratar" and sends newName', async () => {
    mockApi([draw('Iara')])
    renderHire('admin')

    await pickRole('Tecnologia', 'Dev fullstack')
    await screen.findByRole('heading', { name: /Iara/ })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(
      await screen.findByText('Tecnologia ainda não tem squad'),
    ).toBeDefined()
    fireEvent.change(screen.getByLabelText('Nome do squad'), {
      target: { value: '  Squad Plataforma ' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )

    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith(
        '/companies/c1/agents',
        expect.objectContaining({
          roleId: fullstack.id,
          squad: { newName: 'Squad Plataforma' },
        }),
      ),
    )
  })

  it('name_taken returns to meet step with API message', async () => {
    mockApi([draw('Iara'), draw('Bento', 5)])
    renderHire()
    await pickRole('Marketing', 'Estrategista de campanha')
    await screen.findByRole('heading', { name: /Iara/ })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { name: 'Em qual squad Iara entra?' })
    await screen.findByRole('radio', { name: /Squad Lançamentos/ })
    post.mockRejectedValueOnce(apiError(409, 'name_taken'))
    fireEvent.click(screen.getByRole('button', { name: 'Contratar Iara' }))

    expect(
      await screen.findByRole('heading', { name: 'Conheça quem vai chegar' }),
    ).toBeDefined()
    expect(
      screen.getByText('Já existe um agente ativo com esse nome.'),
    ).toBeDefined()
    const redraw = screen.getByRole('button', { name: 'Sortear de novo' })
    expect(redraw.getAttribute('data-variant')).toBe('default')
    // só segue depois de sortear de novo
    const next = screen.getByRole('button', { name: 'Continuar' })
    expect(next.hasAttribute('disabled')).toBe(true)
    fireEvent.click(redraw)
    await waitFor(() => expect(next.hasAttribute('disabled')).toBe(false))
    expect(
      screen.queryByText('Já existe um agente ativo com esse nome.'),
    ).toBeNull()
  })

  it('member sees forbidden entry and no hire button in tree', async () => {
    mockApi()
    session.mockResolvedValue(me('member'))
    renderWithProviders(
      <SidebarProvider>
        <CompanyTree />
        <HireView />
      </SidebarProvider>,
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Só Dono e Admin contratam agentes.',
      }),
    ).toBeDefined()
    const tree = await screen.findByRole('navigation', { name: 'Empresa' })
    await within(tree).findByText('Marketing')
    expect(
      within(tree).queryByRole('link', { name: 'Contratar agente' }),
    ).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(get).not.toHaveBeenCalledWith('/companies/c1/roles')
  })
})
