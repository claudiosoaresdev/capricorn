import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CompanyRole } from '@/lib/api/types'
import {
  getProjectPermissions,
  revokeException,
} from '@/services/project-permissions.service'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { apiError } from '@/testing/api-error'
import { sessionAs } from '@/testing/hire-fixtures'
import {
  defaultMatrix,
  exceptionItem,
  permissionsView,
} from '@/testing/permission-fixtures'
import { threeProjects } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { AgentPermissionsView } from './agent-permissions-view'

vi.mock('next/navigation', () => ({ useParams: () => ({ companyId: 'c1' }) }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
vi.mock('@/services/project-permissions.service', () => ({
  getProjectPermissions: vi.fn(),
  revokeException: vi.fn(),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const session = vi.mocked(getCurrentUser)
const projects = vi.mocked(listProjects)
const getPermissions = vi.mocked(getProjectPermissions)
const revoke = vi.mocked(revokeException)

const cellsOf = (rank: string) => {
  const header = screen.getByRole('rowheader', { name: new RegExp(rank) })
  const row = header.closest('tr')
  if (!row) throw new Error(rank)
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.getAttribute('aria-label'))
}

const pip = exceptionItem({
  id: 'e9',
  agentId: 'a9',
  agentName: 'Pip',
  agentRank: 'RECRUIT',
  action: 'EDIT',
  reason: 'rank_dropped',
})

function renderView(role: CompanyRole = 'owner') {
  session.mockResolvedValue(sessionAs(role, role === 'member' ? ['p1'] : []))
  return renderWithProviders(<AgentPermissionsView companyId="c1" />)
}

describe('AgentPermissionsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    projects.mockResolvedValue(threeProjects())
    const matrix = defaultMatrix()
    matrix.ELITE.PUSH = 'deny'
    getPermissions.mockResolvedValue(
      permissionsView({ matrix, exceptions: [exceptionItem()], fallen: [pip] }),
    )
  })

  it('matriz do projeto atual: ✓, "Pede" e "—" por rank e ação', async () => {
    renderView()

    expect(
      await screen.findByRole('rowheader', { name: /Operador/ }),
    ).toBeDefined()
    expect(getPermissions).toHaveBeenCalledWith('c1', 'p2')
    expect(
      screen.getByRole('heading', { name: 'Permissões dos agentes' }),
    ).toBeDefined()
    expect(
      screen.getByText(/Neste projeto você só pode tirar permissões/),
    ).toBeDefined()
    expect(
      (screen.getByRole('combobox', { name: 'Projeto' }) as HTMLSelectElement)
        .value,
    ).toBe('p2')
    expect(
      screen.getAllByRole('columnheader').map((header) => header.textContent),
    ).toEqual([
      'Rank',
      'Lê',
      'Edita',
      'Comandos',
      'Push',
      'Merge',
      'Planos',
      'Contratar',
    ])
    // acima do rank vira pedido na Sua vez
    expect(cellsOf('Operador')).toEqual([
      'Pode',
      'Pode',
      'Pede',
      'Pede',
      'Pede',
      'Pede',
      'Pede',
    ])
    // o projeto tirou o push da Elite
    expect(cellsOf('Elite')[3]).toBe('Não pode')
    expect(screen.queryByText(/só leitura/)).toBeNull()
    expect(screen.queryByText(/Você é Membro/)).toBeNull()
  })

  it('trocar de projeto refaz a consulta', async () => {
    renderView()
    const select = await screen.findByRole('combobox', { name: 'Projeto' })
    await screen.findByRole('rowheader', { name: /Lenda/ })

    fireEvent.change(select, { target: { value: 'p3' } })

    await waitFor(() => expect(getPermissions).toHaveBeenCalledWith('c1', 'p3'))
    expect((select as HTMLSelectElement).value).toBe('p3')
  })

  it('exceções ativas com Revogar: chama o POST e a exceção some', async () => {
    let finish = () => {}
    revoke.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    const mira = exceptionItem({ id: 'e2', agentName: 'Mira', action: 'MERGE' })
    getPermissions.mockResolvedValue(
      permissionsView({ exceptions: [exceptionItem(), mira], fallen: [pip] }),
    )
    renderView()

    expect(
      await screen.findByText('Rook · Especialista pode fazer push'),
    ).toBeDefined()
    expect(screen.getByText('Exceções neste projeto · 3')).toBeDefined()
    expect(
      screen.getByText('Marcado por Ana em 20/11 · cai se Rook perder rank'),
    ).toBeDefined()

    const rook = screen.getByRole('button', {
      name: 'Revogar: Rook pode fazer push',
    })
    fireEvent.click(rook)
    // só o botão da exceção que está sendo revogada fica travado
    await waitFor(() => expect(rook).toHaveProperty('disabled', true))
    expect(
      screen.getByRole('button', { name: 'Revogar: Mira pode fazer merge' }),
    ).toHaveProperty('disabled', false)

    getPermissions.mockResolvedValue(
      permissionsView({ exceptions: [mira], fallen: [pip] }),
    )
    finish()

    await waitFor(() =>
      expect(
        screen.queryByText('Rook · Especialista pode fazer push'),
      ).toBeNull(),
    )
    expect(revoke).toHaveBeenCalledWith('c1', 'p2', 'e1')
  })

  it('falha ao revogar: avisa e recarrega', async () => {
    revoke.mockRejectedValueOnce(apiError(409, 'exception_already_revoked'))
    renderView()

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Revogar: Rook pode fazer push',
      }),
    )

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Esta exceção já foi revogada.'),
    )
    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(2))
  })

  it('Membro vê a matriz e as exceções, sem Revogar', async () => {
    renderView('member')

    expect(
      await screen.findByText('Rook · Especialista pode fazer push'),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Você é Membro: dá para ver, mas só Dono e Admin mudam permissões e exceções.',
      ),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: /Revogar/ })).toBeNull()
  })

  it('as que caíram: selo "Caiu" ou "Revogada"', async () => {
    getPermissions.mockResolvedValue(
      permissionsView({
        fallen: [
          pip,
          exceptionItem({
            id: 'e7',
            agentName: 'Nox',
            agentRank: 'OPERATOR',
            action: 'RUN_COMMAND',
            reason: 'rank_dropped',
            revokedAt: '2026-11-24T12:00:00.000Z',
          }),
          exceptionItem({
            id: 'e8',
            agentName: 'Lia',
            action: 'MERGE',
            reason: 'manual',
            revokedAt: '2026-11-25T12:00:00.000Z',
          }),
        ],
      }),
    )
    renderView()

    const dropped = (
      await screen.findByText('Pip · Recruta podia editar')
    ).closest('li')
    if (!dropped) throw new Error('Pip')
    expect(
      within(dropped).getByText('Caiu: Pip voltou a Recruta'),
    ).toBeDefined()
    expect(within(dropped).getByText('Caiu')).toBeDefined()
    expect(
      screen.getByText('Caiu em 24/11: Nox voltou a Operador'),
    ).toBeDefined()
    const manual = screen
      .getByText('Lia · Especialista podia fazer merge')
      .closest('li')
    if (!manual) throw new Error('Lia')
    expect(within(manual).getByText('Revogada em 25/11')).toBeDefined()
    expect(within(manual).getByText('Revogada')).toBeDefined()
    expect(screen.queryByRole('button', { name: /Revogar/ })).toBeNull()
  })

  it('sem exceções: a contagem zera e diz que não há', async () => {
    getPermissions.mockResolvedValue(permissionsView())
    renderView()

    expect(
      await screen.findByText('Nenhuma exceção neste projeto.'),
    ).toBeDefined()
    expect(screen.getByText('Exceções neste projeto · 0')).toBeDefined()
  })

  it('falha ao carregar: Tentar de novo', async () => {
    getPermissions.mockRejectedValueOnce(apiError(500, 'unknown'))
    renderView()

    expect(
      await screen.findByText('Não deu para carregar as permissões.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(
      await screen.findByRole('rowheader', { name: /Recruta/ }),
    ).toBeDefined()
  })

  it('sem projetos: avisa e não consulta', async () => {
    projects.mockResolvedValue([])
    renderView()

    expect(await screen.findByText('Nenhum projeto')).toBeDefined()
    expect(getPermissions).not.toHaveBeenCalled()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})
