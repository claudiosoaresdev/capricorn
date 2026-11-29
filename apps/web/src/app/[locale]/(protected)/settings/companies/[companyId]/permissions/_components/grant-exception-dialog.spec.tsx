import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Team } from '@/lib/api/types'
import { listTeams } from '@/services/agents.service'
import { grantException } from '@/services/project-permissions.service'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { GrantExceptionDialog } from './grant-exception-dialog'

vi.mock('@/services/agents.service', () => ({ listTeams: vi.fn() }))
vi.mock('@/services/project-permissions.service', () => ({
  grantException: vi.fn(),
}))

const teams = vi.mocked(listTeams)
const grant = vi.mocked(grantException)

const agent = (id: string, name: string, rank: 'recruit' | 'specialist') => ({
  id,
  name,
  rank,
  iconFace: 1,
  iconScheme: 'a' as const,
  roleTitle: null,
  canLeadSquad: false,
  hiredAt: '2026-10-01T15:00:00.000Z',
  status: 'idle' as const,
})

const engineering: Team[] = [
  {
    id: 't1',
    sector: 'technology',
    label: 'Engenharia',
    squads: [
      {
        id: 's1',
        name: 'Squad Web',
        leader: null,
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: '2026-10-12T12:00:00.000Z',
        agents: [
          agent('a1', 'Rook', 'specialist'),
          agent('a2', 'Pip', 'recruit'),
        ],
      },
    ],
  },
]

function renderDialog(onOpenChange = vi.fn()) {
  renderWithProviders(
    <GrantExceptionDialog
      companyId="c1"
      projectId="p1"
      open
      onOpenChange={onOpenChange}
    />,
  )
  return onOpenChange
}

const confirm = () => screen.getByRole('button', { name: 'Dar exceção' })

async function choose(agentName: RegExp, action: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'Agente' }))
  fireEvent.click(await screen.findByRole('option', { name: agentName }))
  fireEvent.click(screen.getByRole('radio', { name: action }))
}

describe('GrantExceptionDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    teams.mockResolvedValue({ capri: null, teams: engineering })
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('escolhe agente e ação, grava e fecha', async () => {
    grant.mockResolvedValueOnce({ id: 'e9' })
    const onOpenChange = renderDialog()

    const dialog = await screen.findByRole('dialog', { name: 'Dar exceção' })
    expect(
      within(dialog).getByText(
        'O agente faz a ação sem pedir neste projeto, mesmo onde a matriz diz não pode. Vale enquanto ele não cair de rank.',
      ),
    ).toBeDefined()
    expect(
      within(dialog).getByText('Vale na próxima vez que o agente rodar.'),
    ).toBeDefined()
    expect(within(dialog).getByText('Escolha um agente')).toBeDefined()
    expect(
      screen.getAllByRole('radio').map((item) => item.textContent),
    ).toEqual(['Lê', 'Edita', 'Comandos', 'Push'])
    // só habilita com agente e ação
    expect(confirm()).toHaveProperty('disabled', true)

    fireEvent.click(screen.getByRole('combobox', { name: 'Agente' }))
    const rook = await screen.findByRole('option', { name: /Rook/ })
    expect(rook.textContent).toContain('Especialista')
    expect(screen.getByRole('option', { name: /Pip/ }).textContent).toContain(
      'Recruta',
    )
    fireEvent.click(rook)
    await waitFor(() => expect(screen.queryByRole('option')).toBeNull())
    expect(
      screen.getByRole('combobox', { name: 'Agente' }).textContent,
    ).toContain('Rook')
    expect(confirm()).toHaveProperty('disabled', true)

    // clicar de novo na ação escolhida tira a escolha
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }))
    expect(confirm()).toHaveProperty('disabled', false)
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }))
    expect(confirm()).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }))
    fireEvent.click(confirm())

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(grant).toHaveBeenCalledWith('c1', 'p1', {
      agentId: 'a1',
      action: 'PUSH',
    })
  })

  it('409 exception_exists: avisa dentro do diálogo, que não fecha', async () => {
    grant.mockRejectedValueOnce(apiError(409, 'exception_exists'))
    const onOpenChange = renderDialog()
    await choose(/Rook/, 'Push')
    fireEvent.click(confirm())

    expect(
      await screen.findByText('Este agente já tem essa exceção neste projeto.'),
    ).toBeDefined()
    expect(onOpenChange).not.toHaveBeenCalled()

    // trocar a escolha tira o aviso
    fireEvent.click(screen.getByRole('radio', { name: 'Edita' }))
    await waitFor(() =>
      expect(
        screen.queryByText('Este agente já tem essa exceção neste projeto.'),
      ).toBeNull(),
    )
  })

  it('falha genérica: "Não deu para dar a exceção"', async () => {
    grant.mockRejectedValueOnce(apiError(500, 'boom'))
    renderDialog()
    await choose(/Pip/, 'Lê')
    fireEvent.click(confirm())

    expect(
      await screen.findByText('Não deu para dar a exceção. Tente de novo.'),
    ).toBeDefined()
  })

  it('falha conhecida (403): a mensagem do código', async () => {
    grant.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderDialog()
    await choose(/Pip/, 'Comandos')
    fireEvent.click(confirm())

    expect(
      await screen.findByText('Você não tem permissão para fazer isso.'),
    ).toBeDefined()
  })

  it('Cancelar fecha sem gravar', async () => {
    const onOpenChange = renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(grant).not.toHaveBeenCalled()
  })

  it('empresa sem agentes: a lista diz que não há', async () => {
    teams.mockResolvedValue({ capri: null, teams: [] })
    renderDialog()
    fireEvent.click(await screen.findByRole('combobox', { name: 'Agente' }))
    expect(await screen.findByText('Nenhum agente na empresa.')).toBeDefined()
  })
})
