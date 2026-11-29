import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  listFeedPosts,
  listMentionables,
  postToFeed,
} from '@/services/feed.service'
import { listPlans } from '@/services/plans.service'
import { getCurrentUser } from '@/services/session.service'
import { apiError } from '@/testing/api-error'
import {
  capriMentionable,
  feedPost,
  generalThread,
  mentionable,
  paperPosts,
  taskThread,
} from '@/testing/feed-fixtures'
import { sessionAs } from '@/testing/hire-fixtures'
import { planTask, planView, vex } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { ThreadView } from './thread-view'

vi.mock('@/services/feed.service', () => ({
  listFeedPosts: vi.fn(),
  postToFeed: vi.fn(),
  listMentionables: vi.fn(),
  listFeedThreads: vi.fn(),
}))
vi.mock('@/services/plans.service', () => ({ listPlans: vi.fn() }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

function renderThread(
  thread = taskThread(),
  draft?: string,
  onDraftChange?: (text: string) => void,
) {
  return renderWithProviders(
    <ThreadView
      thread={thread}
      companyId="c1"
      projectId="p1"
      draft={draft}
      onDraftChange={onDraftChange}
    />,
  )
}

const input = () => screen.getByRole('combobox') as HTMLTextAreaElement

describe('ThreadView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getCurrentUser).mockResolvedValue(sessionAs('owner'))
    vi.mocked(listFeedPosts).mockResolvedValue({
      posts: paperPosts(),
      responding: [],
    })
    vi.mocked(listMentionables).mockResolvedValue([
      capriMentionable,
      mentionable({ agentId: 'vex', name: 'Vex', squadName: 'Squad Busca' }),
    ])
    vi.mocked(listPlans).mockResolvedValue([
      planView({
        status: 'running',
        tasks: [
          planTask({
            id: 't2',
            n: 2,
            title: 'Busca em português',
            squad: { id: 's-busca', name: 'Squad Busca' },
            leader: vex,
            threadId: 'th-2',
            status: 'working',
          }),
        ],
      }),
    ])
  })

  it('thread de tarefa: "TAREFA {n} · PLANO {TÍTULO}", status, squad, líder, agentes, posts e o composer', async () => {
    renderThread()
    expect(screen.getByText('TAREFA 2 · PLANO CENTRAL DE AJUDA')).toBeDefined()
    expect(
      screen.getByRole('heading', { name: 'Busca em português' }),
    ).toBeDefined()
    expect(screen.getByText('Trabalhando')).toBeDefined()
    expect(
      await screen.findByText(
        'Squad Busca · líder Vex · 2 agentes nesta thread · 11 posts',
      ),
    ).toBeDefined()
    expect(screen.getByText('Decisão')).toBeDefined()
    expect(screen.getByText('Pedido de ajuda → Squad Docs')).toBeDefined()
    expect(
      screen.getByRole('log', { name: 'Posts da thread Busca em português' }),
    ).toBeDefined()
    expect(input().getAttribute('placeholder')).toBe(
      'Escreva na thread · use @ para falar com um agente',
    )
    expect(screen.getByText('Tarefa 2 · Busca em português')).toBeDefined()
    expect(listFeedPosts).toHaveBeenCalledWith('c1', 'p1', 'th-2', undefined)
  })

  it('thread de tarefa sem plano carregado: só os agentes e os posts', async () => {
    vi.mocked(listPlans).mockResolvedValue([])
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    renderThread(taskThread({ postCount: 1 }))
    expect(await screen.findByText('1 post')).toBeDefined()
    expect(await screen.findByText('Nenhum post ainda')).toBeDefined()
  })

  it('Geral: "THREAD GERAL", a descrição e "Nenhum post ainda"; composer "Escreva na Geral"', async () => {
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    renderThread(generalThread())
    expect(screen.getByText('THREAD GERAL')).toBeDefined()
    expect(
      screen.getByRole('heading', { name: 'Geral do projeto' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Avisos do sistema, pedidos sem tarefa e resumos da Capri',
      ),
    ).toBeDefined()
    expect(await screen.findByText('Nenhum post ainda')).toBeDefined()
    expect(input().getAttribute('placeholder')).toBe(
      'Escreva na Geral · use @ para falar com um agente',
    )
    expect(screen.getAllByText('Geral do projeto')).toHaveLength(2)
    expect(listPlans).not.toHaveBeenCalled()
  })

  it('tarefa que sumiu: título genérico, sem status', () => {
    renderThread(taskThread({ task: null }))
    expect(
      screen.getByRole('heading', { name: 'Tarefa removida' }),
    ).toBeDefined()
    expect(screen.getAllByText('Tarefa removida')).toHaveLength(2)
  })

  it('enviar com menção: o post entra e "✓ Virou mensagem para {agente} · entra no próximo turno dele"', async () => {
    const mine = feedPost({
      id: 'mine',
      author: { kind: 'person', userId: 'u1', name: 'Claudio' },
      text: '@Vex, prioriza os termos de instalação.',
      createdAt: '2026-12-01T10:00:00.000Z',
    })
    vi.mocked(postToFeed).mockResolvedValue({
      post: mine,
      mentioned: [{ agentId: 'vex', name: 'Vex' }],
    })
    renderThread()
    await screen.findByText('Decisão')
    fireEvent.change(input(), {
      target: { value: '@Vex, prioriza os termos de instalação.' },
    })
    fireEvent.keyDown(input(), { key: 'Enter' })
    await waitFor(() =>
      expect(postToFeed).toHaveBeenCalledWith(
        'c1',
        'p1',
        'th-2',
        '@Vex, prioriza os termos de instalação.',
      ),
    )
    const note = await screen.findByText(/Virou mensagem para/)
    expect(note.textContent).toBe(
      'Virou mensagem para Vex · entra no próximo turno dele',
    )
    // o post é de quem lê (Paper RDO)
    expect(await screen.findByText('Você')).toBeDefined()
    await waitFor(() => expect(input().value).toBe(''))
  })

  it('"@" lista os mencionáveis do projeto, pedidos de novo ao abrir a lista', async () => {
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
    renderThread()
    await waitFor(() =>
      expect(listMentionables).toHaveBeenCalledWith('c1', 'p1'),
    )
    fireEvent.change(input(), { target: { value: '@' } })
    expect(await screen.findByRole('option', { name: /Vex/ })).toBeDefined()
    await waitFor(() => expect(listMentionables).toHaveBeenCalledTimes(2))
  })

  it('o rascunho da thread volta no campo e cada mudança é guardada', () => {
    const onDraftChange = vi.fn()
    renderThread(taskThread(), 'pela metade', onDraftChange)
    expect(input().value).toBe('pela metade')
    fireEvent.change(input(), { target: { value: 'pela metade, agora' } })
    expect(onDraftChange).toHaveBeenLastCalledWith('pela metade, agora')
  })

  it('erro ao enviar: aviso com a mensagem do código e o texto fica', async () => {
    vi.mocked(postToFeed).mockRejectedValue(apiError(404, 'not_found'))
    renderThread()
    fireEvent.change(input(), { target: { value: 'oi' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(await screen.findByRole('alert')).toBeDefined()
    expect(input().value).toBe('oi')
  })

  it('posts que não carregam: aviso com "Tentar de novo"', async () => {
    vi.mocked(listFeedPosts).mockRejectedValueOnce(new Error('boom'))
    renderThread()
    expect(
      await screen.findByText('Não deu para carregar os posts.'),
    ).toBeDefined()
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Nenhum post ainda')).toBeDefined()
  })

  it('quem está respondendo: "{agente} está respondendo" com a ferramenta; na fila, "vai responder quando terminar"', async () => {
    vi.mocked(listFeedPosts).mockResolvedValue({
      posts: paperPosts(),
      responding: [
        {
          agentId: 'vex',
          agentName: 'Vex',
          state: 'working',
          summary: 'Lendo search/sinonimos.json',
        },
        { agentId: 'pip', agentName: 'Pip', state: 'queued', summary: null },
      ],
    })
    renderThread()
    const list = await screen.findByRole('list', {
      name: 'Quem vai responder',
    })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[0]!.textContent).toBe(
      'Vex está respondendoLendo search/sinonimos.json',
    )
    expect(rows[1]!.textContent).toBe(
      'Pip vai responder quando terminar o que está fazendo',
    )
  })

  it('sem ninguém respondendo: sem a lista', async () => {
    renderThread()
    await screen.findByText('Decisão')
    expect(
      screen.queryByRole('list', { name: 'Quem vai responder' }),
    ).toBeNull()
  })

  it('enviar sem menção: o aviso e "Chamar @{líder}" põe a menção no campo', async () => {
    const mine = feedPost({
      id: 'mine',
      author: { kind: 'person', userId: 'u1', name: 'Claudio' },
      text: 'Prioriza os termos de instalação.',
      createdAt: '2026-12-01T10:00:00.000Z',
    })
    vi.mocked(postToFeed).mockResolvedValue({ post: mine, mentioned: [] })
    renderThread()
    await screen.findByText(
      'Squad Busca · líder Vex · 2 agentes nesta thread · 11 posts',
    )
    fireEvent.change(input(), {
      target: { value: 'Prioriza os termos de instalação.' },
    })
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(
      await screen.findByText(
        'Nenhum agente foi chamado. Para um agente responder, mencione com @.',
      ),
    ).toBeDefined()
    await waitFor(() => expect(input().value).toBe(''))
    fireEvent.click(screen.getByRole('button', { name: 'Chamar @Vex' }))
    expect(input().value).toBe('@Vex ')
  })

  it('Geral sem menção: chama a Capri', async () => {
    vi.mocked(listFeedPosts).mockResolvedValue({ posts: [], responding: [] })
    vi.mocked(postToFeed).mockResolvedValue({
      post: feedPost({
        id: 'mine',
        author: { kind: 'person', userId: 'u1', name: 'Claudio' },
      }),
      mentioned: [],
    })
    renderThread(generalThread())
    await screen.findByText('Nenhum post ainda')
    await waitFor(() => expect(listMentionables).toHaveBeenCalled())
    fireEvent.change(input(), { target: { value: 'oi' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Chamar @Capri' }),
    )
    expect(input().value).toBe('@Capri ')
  })
})
