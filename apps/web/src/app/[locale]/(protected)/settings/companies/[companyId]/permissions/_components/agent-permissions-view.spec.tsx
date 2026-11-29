import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CompanyRole, ProjectPermissionsView } from '@/lib/api/types'
import { listTeams } from '@/services/agents.service'
import {
  getProjectPermissions,
  grantException,
  revokeException,
  setPermissionCell,
} from '@/services/project-permissions.service'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { apiError } from '@/testing/api-error'
import { marketingTeams, sessionAs } from '@/testing/hire-fixtures'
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
vi.mock('@/services/agents.service', () => ({ listTeams: vi.fn() }))
vi.mock('@/services/project-permissions.service', () => ({
  getProjectPermissions: vi.fn(),
  revokeException: vi.fn(),
  setPermissionCell: vi.fn(),
  grantException: vi.fn(),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const session = vi.mocked(getCurrentUser)
const projects = vi.mocked(listProjects)
const getPermissions = vi.mocked(getProjectPermissions)
const revoke = vi.mocked(revokeException)
const setCell = vi.mocked(setPermissionCell)
const grant = vi.mocked(grantException)
const teams = vi.mocked(listTeams)

/** O rótulo de cada célula: o do botão (editável) ou o da própria célula. */
const cellsOf = (rank: string) => {
  const header = screen.getByRole('rowheader', { name: new RegExp(rank) })
  const row = header.closest('tr')
  if (!row) throw new Error(rank)
  return within(row)
    .getAllByRole('cell')
    .map(
      (cell) =>
        cell.querySelector('button')?.getAttribute('aria-label') ??
        cell.getAttribute('aria-label'),
    )
}

const pip = exceptionItem({
  id: 'e9',
  agentId: 'a9',
  agentName: 'Pip',
  agentRank: 'RECRUIT',
  action: 'EDIT',
  reason: 'rank_dropped',
})

function renderView(role: CompanyRole = 'owner', searchParams?: string) {
  session.mockResolvedValue(sessionAs(role, role === 'member' ? ['p1'] : []))
  return renderWithProviders(<AgentPermissionsView companyId="c1" />, {
    searchParams,
  })
}

const withMatrix = (
  change: (matrix: ProjectPermissionsView['matrix']) => void,
) => {
  const matrix = defaultMatrix()
  change(matrix)
  return permissionsView({ matrix })
}

describe('AgentPermissionsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: { c1: 'p2' } })
    projects.mockResolvedValue(threeProjects())
    teams.mockResolvedValue({ capri: null, teams: marketingTeams })
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
    const matrix = defaultMatrix()
    matrix.ELITE.PUSH = 'deny'
    matrix.ELITE.MERGE = 'deny'
    getPermissions.mockResolvedValue(
      permissionsView({ matrix, exceptions: [exceptionItem()], fallen: [pip] }),
    )
  })

  it('matriz do projeto atual: ✓, ! e — por rank e ação', async () => {
    renderView()

    expect(
      await screen.findByRole('rowheader', { name: /Operador/ }),
    ).toBeDefined()
    expect(getPermissions).toHaveBeenCalledWith('c1', 'p2')
    expect(
      screen.getByRole('heading', { name: 'Permissões dos agentes' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'O padrão vem do rank. Clique numa célula para trocar: ✓ pode, ! pede na Sua vez, — não pode. A mudança vale na próxima vez que o agente rodar.',
      ),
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
      'Operador · Lê: pode. Clique para mudar para pede na Sua vez.',
      'Operador · Edita: pode. Clique para mudar para pede na Sua vez.',
      'Operador · Comandos: pede na Sua vez. Clique para mudar para não pode.',
      'Operador · Push: pede na Sua vez. Clique para mudar para não pode.',
      'Operador · Merge: pede na Sua vez. Segue o rank.',
      'Operador · Planos: pede na Sua vez. Segue o rank.',
      'Operador · Contratar: sempre pede na Sua vez.',
    ])
    // o projeto tirou o push da Elite
    expect(cellsOf('Elite')[3]).toBe(
      'Elite · Push: não pode. Clique para mudar para pode.',
    )
    expect(cellsOf('Elite')[4]).toBe('Elite · Merge: não pode. Segue o rank.')
    // Merge, Planos e Contratar seguem o rank: não são botões
    expect(
      screen.queryByRole('button', { name: /Merge|Planos|Contratar/ }),
    ).toBeNull()
    expect(
      screen.getByText(
        'Merge, Planos e Contratar seguem o rank e não mudam por projeto. Contratar sempre pede na Sua vez.',
      ),
    ).toBeDefined()
    expect(screen.getByRole('button', { name: 'Dar exceção' })).toBeDefined()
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
      screen.getByText(
        'Dada por Ana em 20/11 · vale enquanto Rook for Especialista ou mais',
      ),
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
    // sem botões na matriz nem "Dar exceção"
    expect(screen.queryByRole('button', { name: /Clique para/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dar exceção' })).toBeNull()
    expect(cellsOf('Recruta')[0]).toBe('Recruta · Lê: pode.')
    expect(cellsOf('Recruta')[4]).toBe(
      'Recruta · Merge: pede na Sua vez. Segue o rank.',
    )
  })

  it('Dono clica numa célula: grava o próximo nível e mostra o que voltou', async () => {
    getPermissions.mockResolvedValue(
      withMatrix((matrix) => {
        matrix.RECRUIT.EDIT = 'deny'
      }),
    )
    let finish = (_: ProjectPermissionsView) => {}
    setCell.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    renderView()

    const cell = await screen.findByRole('button', {
      name: 'Recruta · Edita: não pode. Clique para mudar para pode.',
    })
    fireEvent.click(cell)

    await waitFor(() =>
      expect(setCell).toHaveBeenCalledWith('c1', 'p2', {
        rank: 'RECRUIT',
        action: 'EDIT',
        level: 'allow',
      }),
    )
    // já mostra o próximo enquanto grava
    expect(
      await screen.findByRole('button', {
        name: 'Recruta · Edita: pode. Clique para mudar para pede na Sua vez.',
      }),
    ).toBeDefined()

    const saved = withMatrix((matrix) => {
      matrix.RECRUIT.EDIT = 'allow'
    })
    getPermissions.mockResolvedValue(saved)
    finish(saved)

    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(2))
    expect(cellsOf('Recruta')[1]).toBe(
      'Recruta · Edita: pode. Clique para mudar para pede na Sua vez.',
    )
  })

  it('falha ao gravar a célula: toast e a célula volta', async () => {
    setCell.mockRejectedValueOnce(apiError(500, 'boom'))
    renderView()

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recruta · Lê: pode. Clique para mudar para pede na Sua vez.',
      }),
    )

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Não deu para salvar a mudança. Tente de novo.',
      ),
    )
    expect(cellsOf('Recruta')[0]).toBe(
      'Recruta · Lê: pode. Clique para mudar para pede na Sua vez.',
    )
  })

  it('falha conhecida ao gravar a célula: a mensagem do código', async () => {
    setCell.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderView()

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Lenda · Push: pode. Clique para mudar para pede na Sua vez.',
      }),
    )

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Você não tem permissão para fazer isso.',
      ),
    )
  })

  it('Dar exceção: abre o diálogo, grava e a lista recarrega', async () => {
    grant.mockResolvedValueOnce({ id: 'e9' })
    renderView()

    fireEvent.click(await screen.findByRole('button', { name: 'Dar exceção' }))
    const dialog = await screen.findByRole('dialog', { name: 'Dar exceção' })
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Agente' }))
    fireEvent.click(await screen.findByRole('option', { name: /Vera/ }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Comandos' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar exceção' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(grant).toHaveBeenCalledWith('c1', 'p2', {
      agentId: 'a9',
      action: 'RUN_COMMAND',
    })
    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(2))
  })

  it('?projectId na URL escolhe o projeto', async () => {
    renderView('owner', '?projectId=p3')

    await waitFor(() => expect(getPermissions).toHaveBeenCalledWith('c1', 'p3'))
    expect(getPermissions).not.toHaveBeenCalledWith('c1', 'p2')
    expect(
      await screen.findByRole('rowheader', { name: /Lenda/ }),
    ).toBeDefined()
    expect(
      (
        (await screen.findByRole('combobox', {
          name: 'Projeto',
        })) as HTMLSelectElement
      ).value,
    ).toBe('p3')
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

  it('exceção ativa: vale enquanto o agente for o rank de quando foi dada', async () => {
    getPermissions.mockResolvedValue(
      permissionsView({
        exceptions: [
          exceptionItem({ agentRank: 'ELITE', grantedAtRank: 'OPERATOR' }),
        ],
      }),
    )
    renderView()

    expect(
      await screen.findByText('Rook · Elite pode fazer push'),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Dada por Ana em 20/11 · vale enquanto Rook for Operador ou mais',
      ),
    ).toBeDefined()
  })

  it('dois cliques rápidos na mesma célula: grava em ordem e mostra o último', async () => {
    getPermissions.mockResolvedValue(
      withMatrix((matrix) => {
        matrix.RECRUIT.EDIT = 'deny'
      }),
    )
    const finishers: ((view: ProjectPermissionsView) => void)[] = []
    setCell.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishers.push(resolve)
        }),
    )
    renderView()

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recruta · Edita: não pode. Clique para mudar para pode.',
      }),
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Recruta · Edita: pode. Clique para mudar para pede na Sua vez.',
      }),
    )
    // mostra o último clique enquanto grava
    expect(
      await screen.findByRole('button', {
        name: 'Recruta · Edita: pede na Sua vez. Clique para mudar para não pode.',
      }),
    ).toBeDefined()
    // a segunda gravação espera a primeira (mesma célula)
    await waitFor(() => expect(setCell).toHaveBeenCalledTimes(1))
    expect(setCell).toHaveBeenNthCalledWith(1, 'c1', 'p2', {
      rank: 'RECRUIT',
      action: 'EDIT',
      level: 'allow',
    })

    finishers[0]?.(
      withMatrix((matrix) => {
        matrix.RECRUIT.EDIT = 'allow'
      }),
    )
    await waitFor(() => expect(setCell).toHaveBeenCalledTimes(2))
    expect(setCell).toHaveBeenNthCalledWith(2, 'c1', 'p2', {
      rank: 'RECRUIT',
      action: 'EDIT',
      level: 'ask',
    })
    expect(cellsOf('Recruta')[1]).toBe(
      'Recruta · Edita: pede na Sua vez. Clique para mudar para não pode.',
    )

    const saved = withMatrix((matrix) => {
      matrix.RECRUIT.EDIT = 'ask'
    })
    getPermissions.mockResolvedValue(saved)
    finishers[1]?.(saved)

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Recruta · Edita: pode/ }),
      ).toBeNull(),
    )
    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(3))
    expect(cellsOf('Recruta')[1]).toBe(
      'Recruta · Edita: pede na Sua vez. Clique para mudar para não pode.',
    )
  })

  it('?projectId fora da lista: volta para o projeto atual', async () => {
    renderView('owner', '?projectId=zzz')

    await waitFor(() => expect(getPermissions).toHaveBeenCalledWith('c1', 'p2'))
    expect(getPermissions).not.toHaveBeenCalledWith('c1', 'zzz')
    expect(
      (
        (await screen.findByRole('combobox', {
          name: 'Projeto',
        })) as HTMLSelectElement
      ).value,
    ).toBe('p2')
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
