import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { ApprovalItem, CompanyRole } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { hireApproval, permissionApproval } from '@/testing/approval-fixtures'
import { sessionAs } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { shortCommand } from './approval-format'
import { ApprovalsView } from './approvals-view'

// "18h32" é a hora local: os testes rodam no horário de Brasília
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
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

/** 19h00 em Brasília; o pedido foi feito às 18h32. */
const NOW = new Date('2026-11-27T22:00:00.000Z')

let list: ApprovalItem[] = []
const listReturns = (...items: ApprovalItem[]) => {
  list = items
}

function renderView(role: CompanyRole = 'owner') {
  vi.mocked(getCurrentUser).mockResolvedValue(sessionAs(role))
  return renderWithProviders(<ApprovalsView />)
}

const approvePush = () => screen.findByRole('button', { name: 'Aprovar push' })
const ALWAYS = 'Sempre para Rook neste projeto'
const approved = (over: Partial<ApprovalItem> = {}) =>
  permissionApproval({
    status: 'approved',
    decidedBy: { userId: 'u1', name: 'Ana' },
    decidedAt: NOW.toISOString(),
    undoUntil: new Date(NOW.getTime() + 24_000).toISOString(),
    ...over,
  })

describe('Pedido de permissão no Sua vez', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    get.mockReset()
    post.mockReset()
    device.mobile = false
    useCompanyStore.setState({ lastCompanyId: null })
    listReturns(permissionApproval())
    get.mockImplementation(async () => ({
      data: {
        items: list,
        pendingCount: list.filter((i) => i.status === 'pending').length,
      },
    }))
  })
  afterEach(() => vi.useRealTimers())

  it('mostra o pedido de push com o comando, o rank e o painel do pedido', async () => {
    renderView()
    await approvePush()

    const card = screen.getByRole('article', { name: 'Rook' })
    expect(within(card).getByText('Permissão')).toBeDefined()
    expect(within(card).getByText('Especialista')).toBeDefined()
    expect(within(card).getByText('18h32 · expira em 24 h')).toBeDefined()
    expect(
      within(card).getByRole('heading', { name: 'Rook quer liberar git push' }),
    ).toBeDefined()
    expect(
      within(card).getByText(
        'Especialista precisa de aprovação para enviar a branch ao remoto. A tarefa espera.',
      ),
    ).toBeDefined()
    expect(
      within(card).getByText('git push origin docs/dark-mode'),
    ).toBeDefined()
    expect(within(card).getByRole('button', { name: 'Recusar' })).toBeDefined()
    expect(within(card).queryByRole('button', { name: 'Ver diff' })).toBeNull()
    expect(within(card).getByRole('checkbox', { name: ALWAYS })).toBeDefined()

    const panel = screen.getByRole('complementary', {
      name: 'Pedido · Permissão',
    })
    expect(within(panel).getByText('Pedido de permissão')).toBeDefined()
    expect(within(panel).getByText('git push · Rook')).toBeDefined()
    expect(
      within(panel).getByText(
        'claude -p → permission prompt tool · Bash(git push) · PUSH',
      ),
    ).toBeDefined()
    expect(within(panel).getByText(ALWAYS)).toBeDefined()
    expect(
      within(panel).getByText(
        'Só Dono ou Admin marcam. Vale só no web-app, fica em Permissões do projeto e cai sozinha se Rook perder rank.',
      ),
    ).toBeDefined()
    expect(
      within(panel).getByText(
        'Depois de aprovar, dá para desfazer por 30 s ou até o push começar, o que vier primeiro.',
      ),
    ).toBeDefined()
    expect(within(panel).queryByText('Pedido por')).toBeNull()
  })

  it('quem não pode marcar (Membro) não vê o Sempre para', async () => {
    listReturns(permissionApproval({ canAlways: false }))
    renderView('member')
    await approvePush()

    expect(screen.queryByRole('checkbox', { name: ALWAYS })).toBeNull()
    expect(screen.queryByText(ALWAYS)).toBeNull()
  })

  it('Dono marca o Sempre para e a aprovação leva { always: true }', async () => {
    post.mockImplementation(async () => {
      listReturns(approved())
      return { data: { approval: approved() } }
    })
    renderView()
    const checkbox = await screen.findByRole('checkbox', { name: ALWAYS })
    fireEvent.click(checkbox)
    fireEvent.click(await approvePush())

    expect(await screen.findByText('O push começa em 24 s')).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/approve', {
      always: true,
    })
    expect(
      screen.getByText(
        'Desfazer vale até lá ou até o push começar, o que vier primeiro.',
      ),
    ).toBeDefined()
    expect(
      screen.getByText('Permissão · Rook · git push origin docs/dark-mode'),
    ).toBeDefined()
  })

  it('sem marcar, a aprovação vai sem corpo', async () => {
    post.mockImplementation(async () => {
      listReturns(approved())
      return { data: { approval: approved() } }
    })
    renderView()
    fireEvent.click(await approvePush())

    expect(await screen.findByText('O push começa em 24 s')).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/approve')
  })

  it.each([
    [
      'READ',
      'Read',
      null,
      'src/app.ts',
      'leitura',
      'Leitura',
      'ler o projeto',
      'A leitura',
    ],
    [
      'EDIT',
      'Edit',
      null,
      'src/app.ts',
      'edição',
      'Edição',
      'editar arquivos do projeto',
      'A edição',
    ],
    [
      'RUN_COMMAND',
      'Bash',
      'npm run build',
      null,
      'npm run',
      'npm run',
      'rodar comandos no projeto',
      'O comando',
    ],
    [
      'MERGE',
      'Bash',
      'git merge main',
      null,
      'git merge',
      'git merge',
      'juntar a branch',
      'O merge',
    ],
  ] as const)(
    '%s: título, corpo e Desfazer da ação',
    async (action, toolName, command, path, thing, title, does, starts) => {
      const permission = { action, toolName, command, path, always: false }
      listReturns(permissionApproval({ permission }))
      post.mockImplementation(async () => {
        listReturns(approved({ permission }))
        return { data: { approval: approved({ permission }) } }
      })
      renderView()

      expect(
        await screen.findByRole('heading', {
          name: `Rook quer liberar ${thing}`,
        }),
      ).toBeDefined()
      expect(
        screen.getByText(
          `Especialista precisa de aprovação para ${does}. A tarefa espera.`,
        ),
      ).toBeDefined()
      expect(screen.getByText((command ?? path)!)).toBeDefined()
      expect(screen.getByText(`${title} · Rook`)).toBeDefined()
      expect(
        screen.getByText(
          `claude -p → permission prompt tool · ${toolName}(${command ? thing : path}) · ${action}`,
        ),
      ).toBeDefined()

      const button = screen.getAllByRole('button', { name: /^Aprovar / })[0]!
      fireEvent.click(button)
      expect(await screen.findByText(`${starts} começa em 24 s`)).toBeDefined()
    },
  )

  it('sem comando nem caminho, a linha mono mostra só a ferramenta', async () => {
    listReturns(
      permissionApproval({
        permission: {
          action: 'READ',
          toolName: 'Glob',
          command: null,
          path: null,
          always: false,
        },
      }),
    )
    renderView()

    expect(
      await screen.findByText(
        'claude -p → permission prompt tool · Glob · READ',
      ),
    ).toBeDefined()
    expect(
      screen.getByRole('heading', { name: 'Rook quer liberar leitura' }),
    ).toBeDefined()
    expect(screen.getByText('Leitura · Rook')).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Aprovar leitura' }),
    ).toBeDefined()
  })

  it('na fila, o pedido de permissão resumido diz o que o agente quer liberar', async () => {
    listReturns(hireApproval(), permissionApproval({ id: 'ap2' }))
    renderView()

    expect(await screen.findByText('Rook quer liberar git push')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(await approvePush()).toBeDefined()
  })

  it('a contratação continua com Contratar e o painel do pedido', async () => {
    listReturns(hireApproval())
    renderView()

    expect(
      await screen.findByRole('button', { name: 'Contratar' }),
    ).toBeDefined()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText('Pedido por')).toBeDefined()
    expect(
      screen.getByText('Depois de aprovar, dá para Desfazer por 30 s.'),
    ).toBeDefined()
  })
})

describe('shortCommand', () => {
  it.each([
    ['git push origin docs/dark-mode', 'git push'],
    ['npm test', 'npm test'],
    ['ls -la', 'ls'],
    ['cat file.txt', 'cat'],
    ['  rm -rf dist  ', 'rm'],
    ['git push && echo ok', 'git push'],
    ['', ''],
  ])('%j vira %j', (command, short) => {
    expect(shortCommand(command)).toBe(short)
  })
})
