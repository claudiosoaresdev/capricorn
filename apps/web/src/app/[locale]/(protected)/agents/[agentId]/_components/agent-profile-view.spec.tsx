import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type {
  AgentDetail,
  AgentEventItem,
  AgentHistoryItem,
  CompanyRole,
} from '@/lib/api/types'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import {
  agentDetail,
  agentEvent,
  historyItem,
  modelsFor,
} from '@/testing/agent-fixtures'
import { apiError } from '@/testing/api-error'
import { sessionAs } from '@/testing/hire-fixtures'
import { projectItem } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { AgentProfileView } from './agent-profile-view'

vi.mock('next-intl', async (original) => ({
  ...(await original<typeof import('next-intl')>()),
  useNow: () => new Date('2026-11-27T12:00:00.000Z'),
}))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), patch: vi.fn() },
}))
const get = vi.mocked(api.get)
const patch = vi.mocked(api.patch)
const session = vi.mocked(getCurrentUser)

type World = {
  agent?: AgentDetail
  history?: AgentHistoryItem[]
  events?: AgentEventItem[]
}

function mockApi({
  agent = agentDetail(),
  history = [historyItem()],
  events = [agentEvent()],
}: World = {}) {
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/history')) return { data: { items: history } }
    if (url.endsWith('/events')) return { data: { items: events } }
    if (url.endsWith('/agents/a1')) return { data: agent }
    throw new Error(`inesperado: ${url}`)
  })
}

/** `projectIds`: os projetos da pessoa; o primeiro é o projeto atual. */
function renderProfile(role: CompanyRole = 'owner', projectIds: string[] = []) {
  session.mockResolvedValue(sessionAs(role, projectIds))
  vi.mocked(listProjects).mockResolvedValue(
    projectIds.map((id) => projectItem({ id })),
  )
  return renderWithProviders(<AgentProfileView agentId="a1" />)
}

const openTab = async (name: string) =>
  fireEvent.mouseDown(await screen.findByRole('tab', { name }))

describe('AgentProfileView', () => {
  beforeEach(() => {
    get.mockReset()
    patch.mockReset()
    session.mockReset()
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
  })

  it('com conversas em outro projeto, Conversar abre o projeto atual', async () => {
    // a conversa mais recente é do p1; o projeto atual é o p5
    mockApi({ history: [historyItem({ projectId: 'p1' })] })
    // o histórico só chega quando o teste solta: o link é conferido depois dele, sempre
    const served = get.getMockImplementation()!
    let deliver!: () => void
    const delivered = new Promise<void>((resolve) => (deliver = resolve))
    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/history')) await delivered
      return served(url)
    })
    renderProfile('owner', ['p5'])

    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(expect.stringMatching(/\/history$/)),
    )
    await act(async () => {
      deliver()
      await delivered
    })

    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('link', { name: 'Conversar com Iara' })[0]
            ?.getAttribute('href'),
        ).toBe('/projects/p5/agents/a1'),
      // sob a carga do turbo inteiro o primeiro render passa de 1 s
      { timeout: 5_000 },
    )
  })

  it('sem conversa, Conversar usa o projeto atual escolhido no seletor', async () => {
    mockApi({ history: [] })
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p8' } })
    renderProfile('owner', ['p7', 'p8'])

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('link', { name: 'Conversar com Iara' })[0]
          ?.getAttribute('href'),
      ).toBe('/projects/p8/agents/a1'),
    )
  })

  it('profile shows locked models with rank label and changes model on click when canEdit', async () => {
    const operator = agentDetail({
      rank: 'operator',
      models: modelsFor('operator'),
    })
    mockApi({ agent: operator })
    patch.mockImplementation(async (_url, body) => ({
      data: { ...operator, ...(body as object) },
    }))
    renderProfile()

    const think = await screen.findByRole('group', { name: 'Pensa com' })
    expect(within(think).getByText('opus-5.5 · Elite')).toBeDefined()
    expect(
      within(think).getByLabelText('opus-5.5, travado até Elite'),
    ).toBeDefined()
    const work = screen.getByRole('group', { name: 'Trabalha com' })
    expect(within(work).getByText('opus · Elite')).toBeDefined()
    expect(
      within(think).getByRole('radio', { name: 'haiku-5.5' }).dataset.state,
    ).toBe('on')

    fireEvent.click(within(think).getByRole('radio', { name: 'sonnet-5.5' }))
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a1', {
        modelId: 'sonnet-5.5',
      }),
    )
    await waitFor(() =>
      expect(
        within(think).getByRole('radio', { name: 'sonnet-5.5' }).dataset.state,
      ).toBe('on'),
    )

    fireEvent.click(
      within(work).getByRole('radio', { name: 'claude -p · sonnet' }),
    )
    await waitFor(() =>
      expect(patch).toHaveBeenLastCalledWith('/companies/c1/agents/a1', {
        workModelId: 'sonnet-5.5',
      }),
    )
    // clicar no que já está escolhido não desmarca nem salva
    fireEvent.click(
      within(work).getByRole('radio', { name: 'claude -p · sonnet' }),
    )
    expect(patch).toHaveBeenCalledTimes(2)
  })

  it('model change refused by the API shows the message', async () => {
    const operator = agentDetail({
      rank: 'operator',
      models: modelsFor('operator'),
    })
    mockApi({ agent: operator })
    patch.mockRejectedValueOnce(apiError(422, 'model_above_rank'))
    renderProfile()

    const think = await screen.findByRole('group', { name: 'Pensa com' })
    fireEvent.click(within(think).getByRole('radio', { name: 'sonnet-5.5' }))
    expect(
      await screen.findByText('Modelo acima do rank do agente.'),
    ).toBeDefined()
  })

  it('recruit shows sonnet locked as Operador and the grade progress', async () => {
    mockApi()
    renderProfile()

    const think = await screen.findByRole('group', { name: 'Pensa com' })
    expect(within(think).getByText('sonnet-5.5 · Operador')).toBeDefined()
    expect(screen.getByText('Ganha nota depois de 10 tarefas')).toBeDefined()
    expect(screen.getByText('3 de 10 tarefas')).toBeDefined()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Iara' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Estrategista de campanha · Squad Lançamentos · Marketing',
      ),
    ).toBeDefined()
    expect(screen.getByText(/contratado em 27\/11 por Claudio/)).toBeDefined()
    expect(
      screen.getByText('Recruta', { selector: '[data-slot=badge]' }),
    ).toBeDefined()
  })

  it('recruit with a stored model above the rank shows it locked and no chip on', async () => {
    mockApi({ agent: agentDetail({ modelId: 'sonnet-5.5' }) })
    renderProfile()

    const think = await screen.findByRole('group', { name: 'Pensa com' })
    expect(within(think).getByText('sonnet-5.5 · Operador')).toBeDefined()
    expect(
      within(think).getByLabelText('sonnet-5.5, travado até Operador'),
    ).toBeDefined()
    expect(within(think).queryByRole('radio', { name: 'sonnet-5.5' })).toBe(
      null,
    )
    for (const radio of within(think).getAllByRole('radio')) {
      expect(radio.dataset.state).toBe('off')
    }
  })

  it('recruit shows the "Até lá fica Recruta" note; other ranks do not', async () => {
    mockApi()
    const { unmount } = renderProfile()
    expect(await screen.findByText(/Até lá fica Recruta/)).toBeDefined()
    unmount()

    mockApi({
      agent: agentDetail({ rank: 'operator', models: modelsFor('operator') }),
    })
    renderProfile()
    await screen.findByRole('group', { name: 'Pensa com' })
    expect(screen.queryByText(/Até lá fica Recruta/)).toBe(null)
  })

  it('Capri ficha has no rename pencil nor the recruit note', async () => {
    mockApi({
      agent: agentDetail({
        name: 'Capri',
        rank: 'legend',
        role: {
          id: 'board.director',
          title: 'Diretora',
          sector: 'board',
          summary: 'Coordena os agentes.',
          responsibilities: ['Coordena'],
          canLeadSquad: false,
        },
        squad: null,
        models: modelsFor('legend'),
      }),
    })
    renderProfile()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Capri' }),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Renomear' })).toBe(null)
    expect(screen.queryByText(/Até lá fica Recruta/)).toBe(null)
  })

  it('breadcrumb separators are siblings of the items (no li inside li)', async () => {
    mockApi()
    const { container } = renderProfile()

    await screen.findByRole('heading', { level: 1, name: 'Iara' })
    expect(container.querySelectorAll('li li')).toHaveLength(0)
    const path = screen.getByRole('navigation', { name: 'Caminho' })
    expect(within(path).getByText('Marketing')).toBeDefined()
    expect(within(path).getByText('Squad Lançamentos')).toBeDefined()
    expect(
      path.querySelectorAll('[data-slot=breadcrumb-separator]'),
    ).toHaveLength(2)
  })

  it('member sees read-only notice and no edit controls', async () => {
    mockApi({ agent: agentDetail({ canEdit: false }) })
    renderProfile('member', ['p9'])

    expect(
      await screen.findByText('Só Dono e Admin editam esta ficha.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Renomear' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.queryAllByRole('radio')).toEqual([])
    expect(
      screen.getByText('Você vê os modelos, mas só Dono e Admin trocam.'),
    ).toBeDefined()
    expect(screen.getByText('Só Dono e Admin editam')).toBeDefined()
    expect(screen.getByText('claude -p · haiku')).toBeDefined()
  })

  it('rename conflict shows API message', async () => {
    mockApi()
    patch.mockRejectedValueOnce(apiError(409, 'name_taken'))
    renderProfile()

    fireEvent.click(await screen.findByRole('button', { name: 'Renomear' }))
    const input = screen.getByRole('textbox', { name: 'Nome do agente' })
    fireEvent.change(input, { target: { value: ' Vera ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(
      await screen.findByText('Já existe um agente ativo com esse nome.'),
    ).toBeDefined()
    expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a1', {
      name: 'Vera',
    })
    expect(input.getAttribute('aria-invalid')).toBe('true')

    // digitar de novo limpa o erro; cancelar volta para o nome
    fireEvent.change(input, { target: { value: 'Verinha' } })
    expect(
      screen.queryByText('Já existe um agente ativo com esse nome.'),
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('textbox', { name: 'Nome do agente' })).toBeNull()
  })

  it('rename saves the new name; blank or same name does not call the API', async () => {
    const agent = agentDetail()
    mockApi({ agent })
    patch.mockResolvedValueOnce({ data: { ...agent, name: 'Bia' } })
    renderProfile()

    fireEvent.click(await screen.findByRole('button', { name: 'Renomear' }))
    const input = screen.getByRole('textbox', { name: 'Nome do agente' })
    expect(
      (screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.submit(input)
    expect(patch).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Bia' } })
    fireEvent.submit(input)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bia' }),
    ).toBeDefined()
  })

  it('edits personality axes and blurb and saves', async () => {
    const agent = agentDetail()
    mockApi({ agent })
    patch.mockImplementation(async (_url, body) => ({
      data: { ...agent, ...(body as object) },
    }))
    renderProfile()

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Editando')).toBeDefined()
    const tone = screen.getByRole('radiogroup', { name: 'Tom' })
    fireEvent.click(within(tone).getByRole('radio', { name: 'direto' }))
    // desmarcar o escolhido não deixa o eixo vazio
    fireEvent.click(within(tone).getByRole('radio', { name: 'direto' }))
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Postura' })).getByRole(
        'radio',
        { name: 'ousado' },
      ),
    )
    const blurb = screen.getByRole('textbox', { name: 'Jeito de ser' })
    fireEvent.change(blurb, { target: { value: '   ' } })
    const save = screen.getByRole('button', { name: 'Salvar personalidade' })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(blurb, { target: { value: ' Vai direto ao ponto. ' } })
    fireEvent.click(save)

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a1', {
        personality: {
          tone: 'direct',
          pace: 'concise',
          stance: 'bold',
          reporting: 'bullets',
          blurb: 'Vai direto ao ponto.',
        },
      }),
    )
    expect(await screen.findByText('Vai direto ao ponto.')).toBeDefined()
    expect(screen.queryByText('Editando')).toBeNull()
  })

  it('personality save error shows the message; cancel closes the editor', async () => {
    mockApi()
    patch.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderProfile()

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar personalidade' }),
    )
    expect(
      await screen.findByText('Você não tem permissão para fazer isso.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByText('Memória · Perfil')).toBeDefined()
  })

  it('shows "Salvando…" while the personality is saved', async () => {
    mockApi()
    patch.mockReturnValueOnce(new Promise(() => {}))
    renderProfile()

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar personalidade' }),
    )
    expect(
      await screen.findByRole('button', { name: 'Salvando…' }),
    ).toBeDefined()
  })

  it('empty memory without any project hides the chat call; history still loading', async () => {
    const agent = agentDetail({
      memory: {
        profile: { company: [], people: [], work: [] },
        updatedAt: null,
      },
    })
    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/history')) return new Promise(() => {})
      return { data: agent }
    })
    renderProfile()

    await openTab('Memória')
    expect(
      await screen.findByText('Iara ainda não guardou nada.'),
    ).toBeDefined()
    expect(
      screen.queryByRole('link', { name: 'Conversar com Iara' }),
    ).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Histórico' }))
    expect(screen.queryByText('Sem conversas ainda.')).toBeNull()
  })

  it('agent without personality starts the editor from the first values', async () => {
    const agent = agentDetail({
      personality: null,
      role: null,
      squad: null,
      hiredBy: null,
    })
    mockApi({ agent })
    patch.mockResolvedValueOnce({ data: agent })
    renderProfile()

    expect(await screen.findByText('Sem personalidade definida.')).toBeDefined()
    expect(screen.getByText(/contratado em 27\/11 por Capri/)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Jeito de ser' }), {
      target: { value: 'Calma.' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar personalidade' }),
    )
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a1', {
        personality: {
          tone: 'direct',
          pace: 'concise',
          stance: 'cautious',
          reporting: 'bullets',
          blurb: 'Calma.',
        },
      }),
    )
  })

  it('side panel shows the memory profile and opens the Memória tab', async () => {
    mockApi()
    renderProfile()

    const panel = await screen.findByRole('complementary', {
      name: 'Memória · Perfil',
    })
    expect(
      within(panel).getByText(
        '• Campanha de dezembro é a prioridade do squad.',
      ),
    ).toBeDefined()
    expect(within(panel).getAllByText('Nada ainda.')).toHaveLength(2)
    expect(within(panel).getByText('atualizado há 2 horas')).toBeDefined()

    fireEvent.click(
      within(panel).getByRole('button', { name: 'Ver memória completa' }),
    )
    expect(await screen.findByRole('radio', { name: 'Perfil' })).toBeDefined()
    expect(
      screen.getByRole('complementary', { name: 'Memória · Histórico' }),
    ).toBeDefined()
  })

  it('empty memory shows "{nome} ainda não guardou nada."', async () => {
    mockApi({
      agent: agentDetail({
        memory: {
          profile: { company: [], people: [], work: [] },
          updatedAt: null,
        },
      }),
      history: [],
    })
    renderProfile('owner', ['p7'])

    await openTab('Memória')
    expect(
      await screen.findByText('Iara ainda não guardou nada.'),
    ).toBeDefined()
    const panel = screen.getByRole('complementary', {
      name: 'Memória · Histórico',
    })
    expect(within(panel).getByText('0 conversas')).toBeDefined()
    expect(within(panel).getByText('Sem conversas ainda.')).toBeDefined()
    // sem conversa, o chat vai para o projeto atual
    const chats = screen.getAllByRole('link', { name: 'Conversar com Iara' })
    expect(chats[0]?.getAttribute('href')).toBe('/projects/p7/agents/a1')
  })

  it('memory tab shows the profile and the history segment', async () => {
    mockApi({
      agent: agentDetail({
        memory: {
          profile: { company: ['A'], people: ['B'], work: ['C'] },
          updatedAt: null,
        },
      }),
      history: [
        historyItem(),
        historyItem({ chatId: 'ch2', personName: 'Ana' }),
      ],
    })
    renderProfile()

    await openTab('Memória')
    expect(await screen.findByText('• B')).toBeDefined()
    fireEvent.click(screen.getByRole('radio', { name: 'Histórico' }))
    expect(
      screen.getAllByText('Chat com Ana · web-app').length,
    ).toBeGreaterThan(0)
    // desmarcar o segmento atual não deixa a memória vazia
    fireEvent.click(screen.getByRole('radio', { name: 'Histórico' }))
    expect(screen.getAllByText('Chat com Ana · web-app').length).toBe(2)
    // sem projeto atual, Conversar fica desligado mesmo com conversas
    expect(
      (
        screen.getByRole('button', {
          name: 'Conversar com Iara',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('history failure shows a retry and no project disables the chat button', async () => {
    mockApi()
    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/history')) throw apiError(500, 'internal')
      return { data: agentDetail() }
    })
    renderProfile()

    await openTab('Memória')
    expect(
      await screen.findAllByText('Não deu para carregar as conversas.'),
    ).not.toHaveLength(0)
    expect(
      (
        screen.getByRole('button', {
          name: 'Conversar com Iara',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    fireEvent.click(
      screen.getAllByRole('button', {
        name: 'Tentar de novo',
      })[0] as HTMLElement,
    )
    await waitFor(() =>
      expect(
        get.mock.calls.filter(([url]) => String(url).endsWith('/history'))
          .length,
      ).toBeGreaterThan(1),
    )
  })

  it('Histórico tab lists the events of the profile', async () => {
    mockApi({
      events: [
        agentEvent({
          action: 'agent.model_changed',
          metadata: { field: 'modelId', from: 'haiku-5.5', to: 'sonnet-5.5' },
          at: '2026-11-27T12:04:00.000Z',
        }),
        agentEvent({ action: 'agent.personality_changed' }),
        agentEvent({
          action: 'agent.renamed',
          metadata: { from: 'Iara', to: 'Bia' },
        }),
        agentEvent({ action: 'agent.other', actorName: null }),
        agentEvent({ action: 'agent.model_changed', metadata: null }),
        agentEvent({ actorName: null }),
      ],
    })
    renderProfile()

    await openTab('Histórico')
    expect(
      await screen.findByText('Modelo trocado para sonnet-5.5 por Claudio'),
    ).toBeDefined()
    expect(screen.getByText('Personalidade alterada por Claudio')).toBeDefined()
    expect(
      screen.getByText('Renomeado de Iara para Bia por Claudio'),
    ).toBeDefined()
    expect(screen.getByText('agent.other por Capri')).toBeDefined()
    expect(screen.getByText('Contratado por Capri')).toBeDefined()
    expect(screen.getByText('Modelo trocado para por Claudio')).toBeDefined()
  })

  it('Histórico tab: empty and failure states', async () => {
    mockApi({ events: [] })
    const { unmount } = renderProfile()
    await openTab('Histórico')
    expect(await screen.findByText('Nada registrado ainda.')).toBeDefined()
    unmount()

    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/events')) throw apiError(500, 'internal')
      if (url.endsWith('/history')) return { data: { items: [] } }
      return { data: agentDetail() }
    })
    renderProfile()
    await openTab('Histórico')
    expect(
      await screen.findByText('Não deu para carregar o histórico.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() =>
      expect(
        get.mock.calls.filter(([url]) => String(url).endsWith('/events'))
          .length,
      ).toBeGreaterThan(1),
    )
  })

  it('shows loading and then a retry when the profile fails', async () => {
    get.mockRejectedValue(apiError(404, 'not_found'))
    renderProfile()

    expect(screen.getByText('Carregando a ficha…')).toBeDefined()
    expect(
      await screen.findByText('Não deu para carregar a ficha.'),
    ).toBeDefined()
    mockApi()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iara' }),
    ).toBeDefined()
  })
})
