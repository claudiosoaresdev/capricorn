import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { CompanyRole, TeamsResponse } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { sessionAs } from '@/testing/hire-fixtures'
import { projectItem } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { spendingSquad, spendingView } from '@/testing/spending-fixtures'
import { teamsResponse, technologyTeam } from '@/testing/team-fixtures'

import { TeamsView } from './teams-view'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const get = vi.mocked(api.get)

let teams: TeamsResponse | Error
let spending = spendingView({
  squads: [spendingSquad({ limitUsd: 120, spentUsd: 42, state: 'ok' })],
})

function mockApi() {
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/teams')) {
      if (teams instanceof Error) throw teams
      return { data: teams }
    }
    if (url.endsWith('/spending')) return { data: spending }
    return { data: { projects: [projectItem({ id: 'p1' })] } }
  })
}

function renderView(
  role: CompanyRole = 'owner',
  options: {
    searchParams?: string
    props?: Parameters<typeof TeamsView>[0]
  } = {},
) {
  vi.mocked(getCurrentUser).mockResolvedValue(sessionAs(role, ['p1']))
  return renderWithProviders(<TeamsView {...options.props} />, {
    searchParams: options.searchParams,
  })
}

describe('TeamsView', () => {
  beforeEach(() => {
    get.mockReset()
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
    teams = teamsResponse()
    spending = spendingView({
      squads: [spendingSquad({ limitUsd: 120, spentUsd: 42, state: 'ok' })],
    })
    mockApi()
  })

  it('cabeçalho, organograma e o primeiro squad aberto no painel', async () => {
    const onNewTeam = vi.fn()
    const onNewSquad = vi.fn()
    renderView('owner', { props: { onNewTeam, onNewSquad } })

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Equipes e squads',
      }),
    ).toBeDefined()
    // Capri + 4 + 1 + 1
    expect(screen.getByText('7 agentes · 2 equipes · 3 squads')).toBeDefined()
    expect(get).toHaveBeenCalledWith('/companies/c1/teams')

    const aside = await screen.findByRole('complementary', {
      name: 'Squad Lançamentos',
    })
    expect(await within(aside).findByText('US$ 42 de 120')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Novo squad' }))
    expect(onNewSquad).toHaveBeenCalledWith('t1')
    fireEvent.click(screen.getAllByRole('button', { name: 'Nova equipe' })[0]!)
    expect(onNewTeam).toHaveBeenCalled()
    expect(
      screen.queryByText('Só Dono e Admin mudam equipes e squads.'),
    ).toBeNull()
  })

  it('o squad da URL abre no painel; escolher outro troca; fechar esconde', async () => {
    const onChangeLeader = vi.fn()
    const onMoveAgent = vi.fn()
    renderView('admin', {
      searchParams: '?squad=s3',
      props: { onChangeLeader, onMoveAgent },
    })
    const docs = await screen.findByRole('complementary', {
      name: 'Squad Docs',
    })
    expect(within(docs).getByText('Squad · Tecnologia')).toBeDefined()
    expect(
      screen.getByRole('button', { name: /^Docs/, pressed: true }),
    ).toBeDefined()
    fireEvent.click(within(docs).getByRole('button', { name: 'Trocar' }))
    expect(onChangeLeader).toHaveBeenCalledWith('s3')
    fireEvent.click(within(docs).getByRole('button', { name: 'Mover agente' }))
    expect(onMoveAgent).toHaveBeenCalledWith(null)

    // "Novo squad" vai para a equipe do squad aberto (sem callback: nada)
    fireEvent.click(screen.getByRole('button', { name: 'Novo squad' }))

    fireEvent.click(screen.getByRole('button', { name: /^Conteúdo/ }))
    expect(
      await screen.findByRole('complementary', { name: 'Squad Conteúdo' }),
    ).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^Conteúdo/ }))
    expect(
      await screen.findByRole('complementary', { name: 'Squad Conteúdo' }),
    ).toBeDefined()
  })

  it('squad da URL que não existe: abre o primeiro', async () => {
    renderView('owner', { searchParams: '?squad=zzz' })
    expect(
      await screen.findByRole('complementary', { name: 'Squad Lançamentos' }),
    ).toBeDefined()
  })

  it('Membro: só leitura, sem botões de mudar e com o aviso', async () => {
    renderView('member')
    expect(
      await screen.findByText('Só Dono e Admin mudam equipes e squads.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Novo squad' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova equipe' })).toBeNull()
    const aside = await screen.findByRole('complementary', {
      name: 'Squad Lançamentos',
    })
    expect(within(aside).queryByRole('button', { name: 'Trocar' })).toBeNull()
  })

  it('vazio: só a Capri e "Pedir à Capri" no projeto atual', async () => {
    teams = teamsResponse({ teams: [] })
    renderView('owner')
    expect(await screen.findByText('1 agente · nenhuma equipe')).toBeDefined()
    expect(screen.getByText('Por enquanto, só a Capri.')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Novo squad' })).toBeNull()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(
      (await screen.findByRole('link', { name: 'Pedir à Capri' })).getAttribute(
        'href',
      ),
    ).toBe('/projects/p1/agents/capri')
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar primeira equipe' }),
    )
  })

  it('equipe sem squads: sem painel; "Novo squad" vai para a primeira equipe', async () => {
    teams = teamsResponse({ teams: [technologyTeam([])] })
    const onNewSquad = vi.fn()
    renderView('owner', { props: { onNewSquad } })
    expect(
      await screen.findByText('1 agente · 1 equipe · 0 squads'),
    ).toBeDefined()
    expect(screen.queryByRole('complementary')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Novo squad' }))
    expect(onNewSquad).toHaveBeenCalledWith('t2')
  })

  it('sem projeto: "Pedir à Capri" leva à ficha da Capri', async () => {
    teams = teamsResponse({ teams: [] })
    get.mockImplementation(async (url: string) =>
      url.endsWith('/teams')
        ? { data: teams }
        : url.endsWith('/spending')
          ? { data: spending }
          : { data: { projects: [] } },
    )
    renderView('owner')
    expect(
      (await screen.findByRole('link', { name: 'Pedir à Capri' })).getAttribute(
        'href',
      ),
    ).toBe('/agents/capri')
  })

  it('sem a Capri: conta só os agentes das equipes', async () => {
    teams = teamsResponse({ capri: null, teams: [] })
    renderView('owner')
    expect(await screen.findByText('0 agentes · nenhuma equipe')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Pedir à Capri' })).toBeNull()
  })

  it('falha ao carregar: tenta de novo', async () => {
    teams = new Error('x')
    renderView('owner')
    expect(
      await screen.findByText('Não deu para carregar as equipes.'),
    ).toBeDefined()
    teams = teamsResponse()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Equipes e squads',
      }),
    ).toBeDefined()
  })

  it('carregando', () => {
    get.mockImplementation(() => new Promise(() => {}))
    renderView('owner')
    expect(screen.getByRole('status').textContent).toContain(
      'Carregando as equipes…',
    )
  })
})
