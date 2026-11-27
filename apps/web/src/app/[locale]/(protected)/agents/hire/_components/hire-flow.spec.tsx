import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { HireRole } from '@/lib/api/types'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { apiError } from '@/testing/api-error'
import {
  hireDraw,
  hireRole,
  marketingTeams,
  sessionAs,
  strategist,
} from '@/testing/hire-fixtures'
import { projectItem } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { HireView } from './hire-view'

const nav = vi.hoisted(() => ({ params: {} as Record<string, string> }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => nav.params }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const session = vi.mocked(getCurrentUser)

const copywriter = hireRole({
  id: 'marketing.copywriter',
  title: 'Redator (copy)',
  tools: ['Read'],
})
const social = hireRole({
  id: 'r-co',
  title: 'Social media',
  origin: 'company',
})

let roles: HireRole[] = []

function mockApi() {
  roles = [strategist, copywriter, social]
  get.mockImplementation(async (url: string) =>
    url.endsWith('/roles')
      ? { data: { roles } }
      : { data: { teams: marketingTeams } },
  )
  post.mockImplementation(async (url: string, body?: unknown) => {
    if (url.endsWith('/hires/draw')) return { data: hireDraw('Iara') }
    if (url.endsWith('/roles')) {
      const created = hireRole({
        ...(body as Partial<HireRole>),
        id: 'r-new',
        origin: 'company',
      })
      roles = [...roles, created]
      return { data: { role: created } }
    }
    return { data: { agent: { id: 'a1', name: 'Iara', squadId: 's1' } } }
  })
}

function renderHire(projectIds: string[] = [], searchParams?: string) {
  session.mockResolvedValue(sessionAs('owner', projectIds))
  return renderWithProviders(<HireView />, { searchParams })
}

async function toMarketing() {
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /Marketing/ }))
}

async function hireIara() {
  await toMarketing()
  fireEvent.click(screen.getByRole('radio', { name: /Estrategista/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  await screen.findByRole('heading', { name: /Iara/ })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  await screen.findByRole('radio', { name: /Squad Lançamentos/ })
  fireEvent.click(screen.getByRole('button', { name: 'Contratar Iara' }))
  await screen.findByText('Iara chegou ao Squad Lançamentos como Recruta.')
}

describe('HireView · caminhos', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    session.mockReset()
    nav.params = {}
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
    vi.mocked(listProjects).mockResolvedValue([
      projectItem({ id: 'p1' }),
      projectItem({ id: 'p2', name: 'docs-site' }),
    ])
  })

  it.each(['?step=meet', '?step=squad'])(
    'recarregar em %s volta para Função e a escolha seguinte sorteia',
    async (searchParams) => {
      mockApi()
      const onUrlUpdate = vi.fn()
      session.mockResolvedValue(sessionAs('owner'))
      renderWithProviders(<HireView />, { searchParams, onUrlUpdate })

      expect(
        await screen.findByRole('heading', {
          name: 'Que função você precisa?',
        }),
      ).toBeDefined()
      await waitFor(() =>
        expect(onUrlUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ queryString: '' }),
        ),
      )
      await toMarketing()
      fireEvent.click(screen.getByRole('radio', { name: /Estrategista/ }))
      // ainda em Função até continuar
      expect(
        screen.getByRole('heading', { name: 'Que função você precisa?' }),
      ).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

      expect(await screen.findByRole('heading', { name: /Iara/ })).toBeDefined()
      expect(post).toHaveBeenCalledWith('/companies/c1/hires/draw', {
        roleId: strategist.id,
      })
      expect(
        screen.getByRole('heading', { name: 'Conheça quem vai chegar' }),
      ).toBeDefined()
    },
  )

  it('sortear de novo que falha mantém o sorteio e avisa', async () => {
    mockApi()
    renderHire()
    await toMarketing()
    fireEvent.click(screen.getByRole('radio', { name: /Estrategista/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { name: /Iara/ })

    post.mockRejectedValueOnce(apiError(500, 'x'))
    fireEvent.click(screen.getByRole('button', { name: 'Sortear de novo' }))
    expect(
      await screen.findByText(
        'Não deu para sortear de novo. O sorteio anterior continua valendo.',
      ),
    ).toBeDefined()
    expect(screen.getByRole('heading', { name: /Iara/ })).toBeDefined()
  })

  it('falha ao carregar as funções e tenta de novo', async () => {
    mockApi()
    get.mockRejectedValueOnce(apiError(500, 'x'))
    renderHire()
    expect(
      await screen.findByText('Não deu para carregar as funções.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', { name: 'Que função você precisa?' }),
    ).toBeDefined()
  })

  it('volta de Squad para Conhecer e de Conhecer para Função com a função escolhida', async () => {
    mockApi()
    renderHire()
    await toMarketing()
    fireEvent.click(screen.getByRole('radio', { name: /Estrategista/ }))
    // clicar de novo no escolhido não tira a escolha
    fireEvent.click(screen.getByRole('radio', { name: /Estrategista/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { name: /Iara/ })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByRole('heading', { name: 'Em qual squad Iara entra?' })

    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(
      await screen.findByRole('heading', { name: 'Conheça quem vai chegar' }),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))

    expect(
      await screen.findByRole('heading', { name: 'Estrategista de campanha' }),
    ).toBeDefined()
    expect(
      screen
        .getByRole('radio', { name: /Estrategista/ })
        .getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('sorteio que falha mostra o aviso e tenta de novo', async () => {
    mockApi()
    post.mockRejectedValueOnce(apiError(500, 'x'))
    renderHire()
    await toMarketing()
    fireEvent.click(screen.getByRole('radio', { name: /Redator/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

    fireEvent.click(
      await screen.findByRole('button', { name: 'Tentar de novo' }),
    )
    expect(await screen.findByRole('heading', { name: /Iara/ })).toBeDefined()
  })

  it('contratado: chat no projeto da URL e "Contratar outro" volta para Função', async () => {
    mockApi()
    nav.params = { projectId: 'p1' }
    renderHire()
    await hireIara()

    expect(
      screen
        .getByRole('link', { name: 'Conversar com Iara' })
        .getAttribute('href'),
    ).toBe('/projects/p1/agents/a1')
    fireEvent.click(screen.getByRole('button', { name: 'Contratar outro' }))
    expect(
      await screen.findByRole('heading', { name: 'Que função você precisa?' }),
    ).toBeDefined()
    expect(screen.queryByRole('radio', { checked: true })).toBeNull()
  })

  it('sem projeto na URL usa o projeto atual do seletor', async () => {
    mockApi()
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    renderHire()
    await hireIara()
    expect(
      screen
        .getByRole('link', { name: 'Conversar com Iara' })
        .getAttribute('href'),
    ).toBe('/projects/p2/agents/a1')
  })

  it('sem nenhum projeto, Conversar leva à ficha', async () => {
    mockApi()
    vi.mocked(listProjects).mockResolvedValue([])
    renderHire()
    await hireIara()
    expect(
      screen
        .getByRole('link', { name: 'Conversar com Iara' })
        .getAttribute('href'),
    ).toBe('/agents/a1')
  })

  it('cria uma função da empresa no painel lateral e ela fica escolhida', async () => {
    mockApi()
    renderHire()
    await toMarketing()
    fireEvent.click(screen.getByRole('radio', { name: /Social media/ }))
    const panel = screen.getByRole('complementary', {
      name: 'Função escolhida',
    })
    expect(within(panel).getByText('Marketing · da empresa')).toBeDefined()
    expect(within(panel).queryByText('Ferramentas')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Criar função' }))
    const sheet = await screen.findByRole('dialog')
    const submit = within(sheet).getByRole('button', { name: 'Criar função' })
    expect(submit.hasAttribute('disabled')).toBe(true)

    fireEvent.change(within(sheet).getByLabelText('Nome da função'), {
      target: { value: ' Analista de CRM ' },
    })
    fireEvent.change(within(sheet).getByLabelText('Setor'), {
      target: { value: 'product' },
    })
    fireEvent.click(within(sheet).getByLabelText('Pode liderar squad'))
    expect(within(sheet).getByText('Sim')).toBeDefined()
    fireEvent.change(within(sheet).getByLabelText('Resumo em uma frase'), {
      target: { value: 'Cuida da base.' },
    })
    fireEvent.change(within(sheet).getByLabelText('O que entrega'), {
      target: { value: '• Segmentos\n\n- Réguas de e-mail' },
    })
    fireEvent.change(within(sheet).getByLabelText('Ferramentas'), {
      target: { value: 'Read, Resend MCP,' },
    })
    fireEvent.change(within(sheet).getByLabelText('Skills iniciais'), {
      target: { value: 'regua-de-email' },
    })
    expect(within(sheet).getByText('Resend MCP')).toBeDefined()
    expect(within(sheet).getByText('regua-de-email')).toBeDefined()

    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    fireEvent.click(submit)
    expect(await within(sheet).findByRole('alert')).toBeDefined()
    fireEvent.click(submit)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(post).toHaveBeenLastCalledWith('/companies/c1/roles', {
      title: 'Analista de CRM',
      sector: 'product',
      summary: 'Cuida da base.',
      responsibilities: ['Segmentos', 'Réguas de e-mail'],
      tools: ['Read', 'Resend MCP'],
      starterSkills: ['regua-de-email'],
      canLeadSquad: true,
    })
    expect(
      await screen.findByRole('heading', { name: 'Analista de CRM' }),
    ).toBeDefined()
    expect(
      screen.getByRole('tab', { name: /Produto/ }).getAttribute('data-state'),
    ).toBe('active')
  })

  it('cancelar o painel de criar função limpa os campos', async () => {
    mockApi()
    renderHire()
    fireEvent.click(await screen.findByRole('button', { name: 'Criar função' }))
    const sheet = await screen.findByRole('dialog')
    fireEvent.change(within(sheet).getByLabelText('Nome da função'), {
      target: { value: 'Rascunho' },
    })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Criar função' }))
    const again = await screen.findByRole('dialog')
    const title = within(again).getByLabelText(
      'Nome da função',
    ) as HTMLInputElement
    expect(title.value).toBe('')

    // sem mexer no setor, vale o da aba aberta; enquanto grava, "Criando…"
    fireEvent.change(title, { target: { value: 'Analista' } })
    fireEvent.change(within(again).getByLabelText('Resumo em uma frase'), {
      target: { value: 'Analisa.' },
    })
    fireEvent.change(within(again).getByLabelText('O que entrega'), {
      target: { value: 'Relatórios' },
    })
    let finish: (value: unknown) => void = () => {}
    post.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    fireEvent.click(within(again).getByRole('button', { name: 'Criar função' }))
    expect(
      await within(again).findByRole('button', { name: 'Criando…' }),
    ).toBeDefined()
    expect(post).toHaveBeenLastCalledWith(
      '/companies/c1/roles',
      expect.objectContaining({ sector: 'technology', canLeadSquad: false }),
    )
    finish({ data: { role: hireRole({ id: 'r-2', sector: 'technology' }) } })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
