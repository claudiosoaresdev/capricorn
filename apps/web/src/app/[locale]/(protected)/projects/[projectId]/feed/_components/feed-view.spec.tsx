import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { listTeams } from '@/services/agents.service'
import {
  listFeedPosts,
  listFeedThreads,
  listMentionables,
} from '@/services/feed.service'
import { listPlans } from '@/services/plans.service'
import {
  capriMentionable,
  generalThread,
  paperPosts,
  taskThread,
} from '@/testing/feed-fixtures'
import { projectItem } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { capriCard } from '@/testing/team-fixtures'

import { FeedView } from './feed-view'

vi.mock('@/hooks/use-current-company', () => ({ useCurrentCompany: vi.fn() }))
vi.mock('@/hooks/use-current-project', () => ({ useCurrentProject: vi.fn() }))
vi.mock('@/services/agents.service', () => ({ listTeams: vi.fn() }))
vi.mock('@/services/plans.service', () => ({ listPlans: vi.fn() }))
vi.mock('@/services/session.service', () => ({
  getCurrentUser: vi.fn(async () => null),
}))
vi.mock('@/services/feed.service', () => ({
  listFeedThreads: vi.fn(),
  listFeedPosts: vi.fn(),
  listMentionables: vi.fn(),
  postToFeed: vi.fn(),
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

const company = {
  companyId: 'c1',
  name: 'Capricorn Labs',
  role: 'owner' as const,
  projectIds: [],
}

function renderFeed(searchParams = '', onUrlUpdate = vi.fn()) {
  const { queryClient } = renderWithProviders(<FeedView projectId="p1" />, {
    searchParams,
    onUrlUpdate,
  })
  return { onUrlUpdate, queryClient }
}

describe('FeedView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(useCurrentCompany).mockReturnValue({
      company,
      companies: [company],
      isLoading: false,
    } as never)
    vi.mocked(useCurrentProject).mockReturnValue({
      project: projectItem({ name: 'web-app' }),
      isPending: false,
      select: vi.fn(),
    })
    vi.mocked(listTeams).mockResolvedValue({ capri: capriCard, teams: [] })
    vi.mocked(listPlans).mockResolvedValue([])
    vi.mocked(listMentionables).mockResolvedValue([capriMentionable])
    vi.mocked(listFeedThreads).mockResolvedValue([
      generalThread({ postCount: 2 }),
      taskThread(),
    ])
    vi.mocked(listFeedPosts).mockResolvedValue({
      posts: paperPosts(),
      responding: [],
    })
  })

  it('cabeçalho "Feed" e "{projeto} · {n} threads · tudo que os agentes conversam"; padrão: a Geral', async () => {
    renderFeed()
    expect(
      screen.getByRole('heading', { name: 'Feed', level: 1 }),
    ).toBeDefined()
    expect(
      await screen.findByText(
        'web-app · 2 threads · tudo que os agentes conversam',
      ),
    ).toBeDefined()
    expect(
      await screen.findByRole('heading', {
        name: 'Geral do projeto',
        level: 2,
      }),
    ).toBeDefined()
    expect(screen.getByText('THREADS · 2')).toBeDefined()
    await waitFor(() =>
      expect(listFeedPosts).toHaveBeenCalledWith(
        'c1',
        'p1',
        'th-geral',
        undefined,
      ),
    )
  })

  it('?thread=<id> abre a thread; escolher outra escreve a URL', async () => {
    const { onUrlUpdate } = renderFeed('?thread=th-2')
    expect(
      await screen.findByRole('heading', { name: 'Busca em português' }),
    ).toBeDefined()
    const nav = screen.getByRole('navigation', { name: 'Threads do feed' })
    fireEvent.click(
      within(nav).getByRole('button', { name: /Geral do projeto/ }),
    )
    await waitFor(() =>
      expect(onUrlUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ queryString: '?thread=th-geral' }),
      ),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Geral do projeto',
        level: 2,
      }),
    ).toBeDefined()
  })

  it('celular: "Threads" volta para a lista', async () => {
    const { onUrlUpdate } = renderFeed('?thread=th-2')
    fireEvent.click(await screen.findByRole('button', { name: 'Threads' }))
    await waitFor(() =>
      expect(onUrlUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ queryString: '' }),
      ),
    )
  })

  it('thread que não existe: a Geral', async () => {
    renderFeed('?thread=nada')
    expect(
      await screen.findByRole('heading', {
        name: 'Geral do projeto',
        level: 2,
      }),
    ).toBeDefined()
  })

  it('vazio: "Nada no feed ainda", o texto do Paper e "Pedir algo à Capri" para o chat dela', async () => {
    vi.mocked(listFeedThreads).mockResolvedValue([generalThread()])
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    renderFeed()
    expect(
      await screen.findByRole('heading', { name: 'Nada no feed ainda' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Quando um plano começar, cada tarefa ganha uma thread aqui. Tudo o que os agentes conversarem entre si aparece nesta tela.',
      ),
    ).toBeDefined()
    expect(
      (
        await screen.findByRole('link', { name: 'Pedir algo à Capri' })
      ).getAttribute('href'),
    ).toBe('/projects/p1/agents/capri')
    expect(
      screen.getByText('web-app · 1 thread · tudo que os agentes conversam'),
    ).toBeDefined()
    expect(screen.getByText('Nenhum post ainda')).toBeDefined()
    expect(screen.getByRole('combobox').getAttribute('placeholder')).toBe(
      'Escreva na Geral · use @ para falar com um agente',
    )
  })

  it('vazio sem a Capri: sem o botão', async () => {
    vi.mocked(listTeams).mockResolvedValue({ capri: null, teams: [] })
    vi.mocked(listFeedThreads).mockResolvedValue([generalThread()])
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    renderFeed()
    await screen.findByRole('heading', { name: 'Nada no feed ainda' })
    await waitFor(() => expect(listTeams).toHaveBeenCalled())
    expect(
      screen.queryByRole('link', { name: 'Pedir algo à Capri' }),
    ).toBeNull()
  })

  it('carregando e erro com "Tentar de novo"', async () => {
    vi.mocked(listFeedThreads).mockRejectedValueOnce(new Error('boom'))
    renderFeed()
    expect(screen.getByText('Carregando o feed…')).toBeDefined()
    expect(
      await screen.findByText('Não deu para carregar o feed.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('THREADS · 2')).toBeDefined()
  })

  it('empresa pelo vínculo do projeto; projeto de outra URL: sem nome', async () => {
    const other = { ...company, companyId: 'c2', projectIds: ['p1'] }
    vi.mocked(useCurrentCompany).mockReturnValue({
      company,
      companies: [company, other],
      isLoading: false,
    } as never)
    vi.mocked(useCurrentProject).mockReturnValue({
      project: projectItem({ id: 'p9' }),
      isPending: false,
      select: vi.fn(),
    })
    renderFeed()
    expect(
      await screen.findByText('2 threads · tudo que os agentes conversam'),
    ).toBeDefined()
    expect(listFeedThreads).toHaveBeenCalledWith('c2', 'p1')
  })

  it('sem empresa: nada é pedido', () => {
    vi.mocked(useCurrentCompany).mockReturnValue({
      company: null,
      companies: [],
      isLoading: false,
    } as never)
    renderFeed()
    expect(listFeedThreads).not.toHaveBeenCalled()
    expect(screen.getByText('Carregando o feed…')).toBeDefined()
  })

  it('consulta de fundo que falha: aviso pequeno, a thread e o rascunho ficam', async () => {
    const { queryClient } = renderFeed('?thread=th-2')
    expect(
      await screen.findByRole('heading', { name: 'Busca em português' }),
    ).toBeDefined()
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'rascunho' },
    })
    vi.mocked(listFeedThreads).mockRejectedValueOnce(new Error('boom'))
    await queryClient.refetchQueries()
    expect(
      await screen.findByText('Não deu para atualizar o feed.'),
    ).toBeDefined()
    expect(screen.queryByText('Não deu para carregar o feed.')).toBeNull()
    expect((screen.getByRole('combobox') as HTMLTextAreaElement).value).toBe(
      'rascunho',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() =>
      expect(screen.queryByText('Não deu para atualizar o feed.')).toBeNull(),
    )
  })

  it('o rascunho de cada thread volta ao trocar de thread', async () => {
    renderFeed('?thread=th-2')
    await screen.findByRole('heading', { name: 'Busca em português' })
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'para a busca' },
    })
    const nav = screen.getByRole('navigation', { name: 'Threads do feed' })
    fireEvent.click(
      within(nav).getByRole('button', { name: /Geral do projeto/ }),
    )
    await screen.findByRole('heading', { name: 'Geral do projeto', level: 2 })
    expect((screen.getByRole('combobox') as HTMLTextAreaElement).value).toBe('')
    fireEvent.click(
      within(nav).getByRole('button', { name: /Busca em português/ }),
    )
    await screen.findByRole('heading', { name: 'Busca em português' })
    expect((screen.getByRole('combobox') as HTMLTextAreaElement).value).toBe(
      'para a busca',
    )
  })
})
