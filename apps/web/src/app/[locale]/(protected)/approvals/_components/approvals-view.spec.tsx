import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { ApprovalItem, CompanyRole } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { apiError } from '@/testing/api-error'
import {
  blockingApproval,
  hireApproval,
  permissionApproval,
} from '@/testing/approval-fixtures'
import { sessionAs } from '@/testing/hire-fixtures'
import { planTask, planView } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { ApprovalsView } from './approvals-view'

// "18h40" é a hora local: os testes rodam no horário de Brasília
process.env.TZ = 'America/Sao_Paulo'

const device = vi.hoisted(() => ({ mobile: false }))
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => device.mobile }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

/** 19h00 em Brasília; o pedido padrão foi feito às 18h32. */
const NOW = new Date('2026-11-27T22:00:00.000Z')

let list: ApprovalItem[] = []
const listReturns = (...items: ApprovalItem[]) => {
  list = items
}

function mockApi() {
  get.mockImplementation(async () => ({
    data: {
      items: list,
      pendingCount: list.filter((i) => i.status === 'pending').length,
    },
  }))
}

function renderView(role: CompanyRole = 'owner', searchParams?: string) {
  vi.mocked(getCurrentUser).mockResolvedValue(sessionAs(role))
  return renderWithProviders(<ApprovalsView />, { searchParams })
}

const contratar = () => screen.findByRole('button', { name: 'Contratar' })

describe('ApprovalsView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    get.mockReset()
    post.mockReset()
    device.mobile = false
    useCompanyStore.setState({ lastCompanyId: null })
    listReturns(hireApproval())
    mockApi()
  })
  afterEach(() => vi.useRealTimers())

  it('mostra o pedido de contratação aberto e o painel do pedido', async () => {
    renderView()
    await contratar()

    expect(screen.getByText('1 pedido')).toBeDefined()
    expect(screen.getByText('1 pedido esperando alguém')).toBeDefined()
    expect(
      screen.getByText(
        'Vão para todos que podem aprovar neste projeto. O primeiro que decidir resolve.',
      ),
    ).toBeDefined()
    const card = screen.getByRole('article', { name: 'Iara' })
    expect(within(card).getByText('quer contratar')).toBeDefined()
    expect(within(card).getByText('expira em 24 h')).toBeDefined()
    expect(
      within(card).getByText(
        'Estrategista de campanha · Marketing · Squad Lançamentos',
      ),
    ).toBeDefined()
    expect(
      within(card).getByText(
        '“O plano de dezembro precisa de alguém no briefing.”',
      ),
    ).toBeDefined()
    expect(
      within(card).getByText('caloroso · conciso · cauteloso · bullet points'),
    ).toBeDefined()
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeDefined()

    const panel = screen.getByRole('complementary', {
      name: 'Pedido · Contratação',
    })
    expect(within(panel).getByText('Capri · Diretoria')).toBeDefined()
    expect(within(panel).getByText('web-app')).toBeDefined()
    expect(within(panel).getByText('Quem pode aprovar · 2')).toBeDefined()
    expect(within(panel).getByText('Ana (você)')).toBeDefined()
    expect(within(panel).getByText('Dono')).toBeDefined()
    expect(within(panel).getByText('BL')).toBeDefined()
    expect(within(panel).getByText('Membro do projeto')).toBeDefined()
    expect(
      within(panel).getByText('O primeiro que decidir resolve para todos.'),
    ).toBeDefined()
    expect(within(panel).getByText('hoje 18h32')).toBeDefined()
    expect(within(panel).getByText('Aviso em 20 h')).toBeDefined()
    expect(within(panel).getByText('amanhã 14h32')).toBeDefined()
    expect(within(panel).getByText('amanhã 18h32')).toBeDefined()
    expect(
      within(panel).getByText('Depois de aprovar, dá para Desfazer por 30 s.'),
    ).toBeDefined()
    expect(get).toHaveBeenCalledWith('/companies/c1/approvals', { params: {} })
  })

  it('aprovar mostra Desfazer com a contagem e desfazer volta os botões', async () => {
    const approved = hireApproval({
      status: 'approved',
      decidedBy: { userId: 'u1', name: 'Ana' },
      decidedAt: NOW.toISOString(),
      undoUntil: new Date(NOW.getTime() + 30_000).toISOString(),
    })
    post.mockImplementation(async (url: string) => {
      if (url.endsWith('/approve')) {
        listReturns(approved)
        return { data: { approval: approved } }
      }
      listReturns(hireApproval())
      return { data: { approval: hireApproval() } }
    })
    renderView()
    fireEvent.click(await contratar())

    expect(await screen.findByText('Você aprovou')).toBeDefined()
    expect(screen.getByText('A contratação começa em 30 s')).toBeDefined()
    expect(screen.getByText('19h00')).toBeDefined()
    expect(
      screen.getByRole('progressbar', { name: 'A contratação começa em 30 s' }),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Contratar' })).toBeNull()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/approve')

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await contratar()).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/undo')
    expect(screen.queryByText('Você aprovou')).toBeNull()
  })

  it('com dois pendentes, aprovar o primeiro mantém o Desfazer aberto', async () => {
    const second = hireApproval({
      id: 'ap2',
      hire: { ...hireApproval().hire!, name: 'Lua' },
    })
    listReturns(hireApproval(), second)
    const approved = hireApproval({
      status: 'approved',
      decidedBy: { userId: 'u1', name: 'Ana' },
      decidedAt: NOW.toISOString(),
      undoUntil: new Date(NOW.getTime() + 30_000).toISOString(),
    })
    post.mockImplementation(async () => {
      listReturns(approved, second)
      return { data: { approval: approved } }
    })
    renderView()
    fireEvent.click(await contratar())

    expect(await screen.findByText('Você aprovou')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(screen.getByRole('article', { name: 'Iara' })).toBeDefined()
    expect(screen.queryByRole('article', { name: 'Lua' })).toBeNull()
  })

  it('recusar mostra Desfazer e desfazer volta Contratar e Recusar', async () => {
    const rejected = hireApproval({
      status: 'rejected',
      decidedBy: { userId: 'u1', name: 'Ana' },
      decidedAt: NOW.toISOString(),
      undoUntil: new Date(NOW.getTime() + 30_000).toISOString(),
    })
    post.mockImplementation(async (url: string) => {
      if (url.endsWith('/reject')) {
        listReturns(rejected)
        return { data: { approval: rejected } }
      }
      listReturns(hireApproval())
      return { data: { approval: hireApproval() } }
    })
    renderView()
    await contratar()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recusa' }))

    expect(await screen.findAllByText('Você recusou')).toHaveLength(2)
    expect(screen.getByText('Dá para desfazer por 30 s')).toBeDefined()
    expect(
      screen.getByRole('progressbar', { name: 'Dá para desfazer por 30 s' }),
    ).toBeDefined()
    expect(screen.queryByText('A contratação começa em 30 s')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await contratar()).toBeDefined()
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/undo')
    expect(screen.queryByText('Você recusou')).toBeNull()
  })

  it('depois da janela, a própria decisão aparece como Você aprovou/recusou', async () => {
    const mine = {
      decidedBy: { userId: 'u1', name: 'Ana' },
      decidedAt: '2026-11-27T21:40:00Z',
      undoUntil: '2026-11-27T21:40:30Z',
    }
    listReturns(
      hireApproval({ status: 'approved', ...mine }),
      hireApproval({ id: 'ap2', status: 'rejected', ...mine }),
      hireApproval({
        id: 'ap3',
        status: 'rejected',
        ...mine,
        decidedBy: { userId: 'u3', name: 'Bruno' },
      }),
    )
    renderView()
    expect(await screen.findByText('Você aprovou às 18h40.')).toBeDefined()
    expect(screen.getByText('Aprovado')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[0]!)
    expect(screen.getByText('Você recusou às 18h40.')).toBeDefined()

    // recusado por outra pessoa: o nome dela
    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[1]!)
    expect(
      screen.getByText('Bruno recusou às 18h40. Nada para fazer aqui.'),
    ).toBeDefined()
  })

  it('desfazer tarde demais avisa e mostra o estado do servidor', async () => {
    listReturns(
      hireApproval({
        status: 'approved',
        decidedBy: { userId: 'u1', name: 'Ana' },
        decidedAt: NOW.toISOString(),
        undoUntil: new Date(NOW.getTime() + 10_000).toISOString(),
      }),
    )
    post.mockRejectedValueOnce(apiError(409, 'approval_undo_closed'))
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))
    expect(await screen.findByText('Não dá mais para desfazer.')).toBeDefined()
  })

  it('409 mostra quem decidiu e some com os botões', async () => {
    post.mockImplementation(async () => {
      listReturns(
        hireApproval({
          status: 'approved',
          decidedBy: { userId: 'u3', name: 'Ana' },
          decidedAt: '2026-11-27T21:40:00Z',
        }),
      )
      throw apiError(409, 'approval_already_decided')
    })
    renderView()
    fireEvent.click(await contratar())

    expect(
      await screen.findByText('Ana aprovou às 18h40. Nada para fazer aqui.'),
    ).toBeDefined()
    expect(screen.getByText('Aprovado')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Contratar' })).toBeNull()
  })

  it('410 mostra que expirou e a Capri segue sem', async () => {
    post.mockImplementation(async () => {
      listReturns(hireApproval({ status: 'expired' }))
      throw apiError(410, 'approval_expired')
    })
    renderView()
    fireEvent.click(await contratar())

    expect(await screen.findByText('Expirou')).toBeDefined()
    expect(
      screen.getByText('A Capri segue sem essa contratação.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Contratar' })).toBeNull()
  })

  it('recusar abre o motivo opcional e mostra quem recusou', async () => {
    post.mockImplementation(async () => {
      const rejected = hireApproval({
        status: 'rejected',
        decidedBy: { userId: 'u1', name: 'Ana' },
        decidedAt: NOW.toISOString(),
        rejectReason: 'Ainda não.',
      })
      listReturns(rejected)
      return { data: { approval: rejected } }
    })
    renderView()
    await contratar()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    fireEvent.change(screen.getByLabelText('Motivo (opcional)'), {
      target: { value: '  Ainda não.  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recusa' }))

    expect(await screen.findByText('Você recusou às 19h00.')).toBeDefined()
    expect(screen.getByText('Recusado')).toBeDefined()
    expect(screen.getByText('“Ainda não.”')).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/reject', {
      reason: 'Ainda não.',
    })
  })

  it('recusar sem motivo e erro inesperado avisa', async () => {
    post.mockRejectedValueOnce(apiError(500, 'internal'))
    renderView()
    await contratar()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recusa' }))
    expect(
      await screen.findByText('Algo deu errado. Tente de novo.'),
    ).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/reject', {})
  })

  it('membro sem pedidos vê o estado vazio', async () => {
    listReturns()
    renderView('member')
    expect(await screen.findByText('Nada esperando você agora.')).toBeDefined()
    expect(
      screen.getByText(
        'Quando um agente precisar de alguém, o pedido aparece aqui.',
      ),
    ).toBeDefined()
    expect(screen.getByText('nenhum pedido')).toBeDefined()
  })

  it('os outros pedidos ficam resumidos e Abrir troca o selecionado', async () => {
    listReturns(
      hireApproval(),
      hireApproval({
        id: 'ap2',
        // pedido às 22h00 de ontem: 21 h atrás, aviso em amarelo
        createdAt: '2026-11-27T01:00:00.000Z',
        expiresAt: '2026-11-28T01:00:00.000Z',
        hire: { ...hireApproval().hire!, name: 'Lua', roleTitle: 'Redatora' },
      }),
      hireApproval({
        id: 'ap3',
        status: 'executed',
        hiredAgentId: 'a9',
        decidedBy: { userId: 'u3', name: 'Bruno' },
        decidedAt: '2026-11-27T21:40:00Z',
        hire: { ...hireApproval().hire!, name: 'Vera' },
      }),
      hireApproval({
        id: 'ap4',
        status: 'failed',
        failureReason: 'o nome já está em uso',
        createdAt: '2026-11-26T15:00:00.000Z',
        hire: { ...hireApproval().hire!, name: 'Nyx' },
      }),
      hireApproval({
        id: 'ap5',
        status: 'executed',
        createdAt: '2026-11-20T12:00:00.000Z',
        hire: { ...hireApproval().hire!, name: 'Zed' },
      }),
    )
    renderView()
    await contratar()

    const rows = screen.getAllByRole('button', { name: 'Abrir' })
    expect(rows).toHaveLength(4)
    // decididos mostram o estado e a hora no lugar do prazo
    expect(screen.getByText('Contratado · hoje 18h40')).toBeDefined()
    expect(screen.getByText('Não contratado · ontem 12h00')).toBeDefined()
    expect(screen.getByText('Contratado · 20/11 09h00')).toBeDefined()
    expect(screen.getAllByText(/nasce Recruta/)).toHaveLength(1)
    expect(
      screen.getByText('Contratar Lua, Redatora, para o Squad Lançamentos'),
    ).toBeDefined()
    expect(
      screen.getByText('nasce Recruta · haiku-5.5 · expira em 3 h'),
    ).toBeDefined()
    expect(screen.getAllByText('Contratação')).toHaveLength(4)

    fireEvent.click(rows[0]!)
    const lua = screen.getByRole('article', { name: 'Lua' })
    expect(within(lua).getByText('expira em 3 h').className).toContain(
      'text-warn-text',
    )
    expect(lua.className).toContain('border-warn')

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[1]!)
    expect(screen.getByText('Contratado')).toBeDefined()
    const link = await screen.findByRole('link', {
      name: 'Ver a ficha de Vera',
    })
    expect(link.getAttribute('href')).toBe('/agents/a9')

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[2]!)
    expect(
      screen.getByText('Não deu para contratar: o nome já está em uso'),
    ).toBeDefined()
    expect(screen.getByText('Não contratado')).toBeDefined()
    expect(screen.getByText('ontem 12h00')).toBeDefined()

    // contratado sem o id do agente: sem link
    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[3]!)
    expect(screen.getByRole('article', { name: 'Zed' })).toBeDefined()
    expect(screen.queryByRole('link', { name: /Zed/ })).toBeNull()
    expect(screen.getByText('20/11 09h00')).toBeDefined()
  })

  it('pedido de outro tipo usa Aprovar e o rótulo do tipo', async () => {
    const { hire: _hire, ...base } = hireApproval()
    const permission = {
      ...base,
      id: 'ap9',
      type: 'permission' as const,
      requestedBy: { ...base.requestedBy, name: 'Rook', roleTitle: 'Dev' },
    }
    listReturns(
      permission,
      {
        ...permission,
        id: 'ap10',
        status: 'expired',
        // venceu às 19h05 (pedido às 18h32): o resumo mostra quando expirou
        expiresAt: '2026-11-27T22:05:00.000Z',
      },
      { ...permission, id: 'ap11', status: 'executed' },
    )
    renderView()
    expect(await screen.findByRole('button', { name: 'Aprovar' })).toBeDefined()
    expect(
      screen.getByRole('complementary', { name: 'Pedido · Permissão' }),
    ).toBeDefined()
    expect(screen.getAllByText('Rook pede: Permissão')).toHaveLength(2)
    expect(screen.getByText('Expirou · hoje 19h05')).toBeDefined()
    expect(screen.getByText('Aprovado · hoje 18h32')).toBeDefined()
    expect(screen.getAllByText('expira em 24 h').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[0]!)
    expect(screen.getByText('Expirou')).toBeDefined()
    expect(screen.queryByText('A Capri segue sem essa contratação.')).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[1]!)
    expect(screen.getByText('Aprovado')).toBeDefined()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('decisão sem quem decidiu nem motivo da falha ainda aparece', async () => {
    listReturns(
      hireApproval({ status: 'failed' }),
      hireApproval({ id: 'ap2', status: 'approved' }),
    )
    renderView()
    expect(
      await screen.findByText('Não deu para contratar:', { exact: false }),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(
      screen.getByText('aprovou às 18h32. Nada para fazer aqui.', {
        exact: false,
      }),
    ).toBeDefined()
  })

  it('filtra pelo projeto da URL', async () => {
    renderView('owner', '?projectId=p1')
    await contratar()
    expect(get).toHaveBeenCalledWith('/companies/c1/approvals', {
      params: { projectId: 'p1' },
    })
  })

  it('no celular não há painel: o detalhe abre abaixo do cartão', async () => {
    device.mobile = true
    renderView()
    await contratar()
    expect(
      screen.getByText('Agentes parados esperando você, em todos os projetos.'),
    ).toBeDefined()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.getByText('Quem pode aprovar · 2')).toBeDefined()
  })

  it('falha ao carregar: tentar de novo', async () => {
    get.mockRejectedValueOnce(apiError(500, 'internal'))
    renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Tentar de novo' }),
    )
    expect(await contratar()).toBeDefined()
  })
  describe('expirou · pausado · sem aprovação', () => {
    const RESUME = '/companies/c1/projects/p1/plans/pl1/tasks/t2/resume'
    /** O plano em que o Rook está pausado (a thread da tarefa 2 é `th2`). */
    const plans = (threadId: string | null = 'th2') => [
      planView({
        id: 'pl1',
        tasks: [planTask({ id: 't2', n: 2, threadId })],
      }),
    ]
    const serve = (planList = plans()) =>
      get.mockImplementation(async (url: string) =>
        url.endsWith('/plans')
          ? { data: planList }
          : {
              data: {
                items: list,
                pendingCount: list.filter(
                  (i) =>
                    i.status === 'pending' || i.state === 'expired_blocking',
                ).length,
              },
            },
      )

    beforeEach(() => {
      toast.error.mockReset()
      listReturns(blockingApproval())
      serve()
    })

    it('o cartão e o painel do pedido expirado que pausou o passo', async () => {
      renderView()
      const card = await screen.findByRole('article', { name: 'Rook' })

      expect(
        within(card).getByText('Expirou · Pausado · Sem aprovação'),
      ).toBeDefined()
      expect(within(card).getByText('expirou hoje 18h32')).toBeDefined()
      expect(
        within(card).getByText('O push do Rook ficou sem resposta'),
      ).toBeDefined()
      expect(
        within(card).getByText(
          'A tarefa depende dele, então o passo ficou Pausado · Sem aprovação. Nada roda até alguém retomar.',
        ),
      ).toBeDefined()
      expect(
        within(card).getByRole('button', { name: 'Retomar e pedir de novo' }),
      ).toBeDefined()
      expect(
        within(card).getByRole('link', { name: 'Ver a tarefa' }),
      ).toBeDefined()
      for (const name of ['Aprovar push', 'Recusar']) {
        expect(within(card).queryByRole('button', { name })).toBeNull()
      }
      expect(screen.queryByText('Sempre para Rook neste projeto')).toBeNull()

      const panel = screen.getByRole('complementary', {
        name: 'Pedido · Permissão',
      })
      expect(
        within(panel).getByText('Pedido de permissão · expirado'),
      ).toBeDefined()
      expect(within(panel).getByText('git push · Rook')).toBeDefined()
      expect(within(panel).getByText('ontem 18h32')).toBeDefined()
      expect(within(panel).getByText('Expirou')).toBeDefined()
      expect(
        within(panel).getByText('hoje 18h32 · ninguém decidiu'),
      ).toBeDefined()
      expect(within(panel).getByText('Se a ação fosse opcional')).toBeDefined()
      expect(
        within(panel).getByText(
          'O agente seguiria sem ela e o pedido sairia da fila. Aqui o plano depende do push, então o passo pausou.',
        ),
      ).toBeDefined()
      expect(
        within(panel).getByText('Retomar cria um pedido novo com mais 24 h.'),
      ).toBeDefined()
      expect(within(panel).queryByText(/Depois de aprovar/)).toBeNull()
    })

    it('Retomar e pedir de novo manda a tarefa de cima e o item sai da fila', async () => {
      post.mockImplementation(async () => {
        listReturns()
        return { data: planView() }
      })
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Retomar e pedir de novo' }),
      )

      await waitFor(() => expect(post).toHaveBeenCalledWith(RESUME))
      expect(
        await screen.findByText('Nada esperando você agora.'),
      ).toBeDefined()
    })

    it('erro ao retomar vira aviso', async () => {
      post.mockRejectedValue(apiError(409, 'task_not_paused'))
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Retomar e pedir de novo' }),
      )
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          'Esta tarefa não está pausada.',
        ),
      )
    })

    it('Ver a tarefa abre a thread da tarefa no feed do projeto', async () => {
      renderView()
      const link = await screen.findByRole('link', { name: 'Ver a tarefa' })
      await waitFor(() =>
        expect(link.getAttribute('href')).toBe('/projects/p1/feed?thread=th2'),
      )
    })

    it('sem thread da tarefa (ou plano não carregado), vai ao feed do projeto', async () => {
      serve(plans(null))
      renderView()
      const link = await screen.findByRole('link', { name: 'Ver a tarefa' })
      await waitFor(() =>
        expect(get).toHaveBeenCalledWith(expect.stringMatching(/plans$/)),
      )
      expect(link.getAttribute('href')).toBe('/projects/p1/feed')
    })

    it('com pendente na frente, o pausado fica resumido e Abrir mostra o cartão', async () => {
      listReturns(permissionApproval({ id: 'ap9' }), blockingApproval())
      renderView()
      await screen.findByRole('button', { name: 'Aprovar push' })
      // pedido ontem 18h32, expirou hoje 18h32: o resumo mostra a expiração
      expect(screen.getByText('Expirou · hoje 18h32')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
      expect(
        await screen.findByText('O push do Rook ficou sem resposta'),
      ).toBeDefined()
    })

    it('expirado sem tarefa do plano segue como um pedido expirado comum', async () => {
      listReturns(blockingApproval({ task: undefined }))
      renderView()
      const card = await screen.findByRole('article', { name: 'Rook' })
      expect(within(card).getByText('Expirou')).toBeDefined()
      expect(within(card).queryByText(/Pausado/)).toBeNull()
      expect(
        screen.queryByText('Retomar cria um pedido novo com mais 24 h.'),
      ).toBeNull()
    })

    it('expirado sem pedido de permissão segue como um pedido expirado comum', async () => {
      listReturns(blockingApproval({ permission: undefined }))
      renderView()
      const card = await screen.findByRole('article', { name: 'Rook' })
      expect(within(card).queryByText(/Pausado/)).toBeNull()
    })
  })

  describe('?approval=', () => {
    it('abre o pedido indicado na URL', async () => {
      listReturns(hireApproval(), permissionApproval({ id: 'ap9' }))
      renderView('owner', '?approval=ap9')
      expect(
        await screen.findByRole('button', { name: 'Aprovar push' }),
      ).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Contratar' })).toBeNull()
    })

    it('id que não está na lista: abre o primeiro pendente', async () => {
      listReturns(hireApproval(), permissionApproval({ id: 'ap9' }))
      renderView('owner', '?approval=sumiu')
      expect(await contratar()).toBeDefined()
    })
  })
})
