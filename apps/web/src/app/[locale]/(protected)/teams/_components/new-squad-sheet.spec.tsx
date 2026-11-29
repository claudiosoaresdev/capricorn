import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'
import { marketingTeam } from '@/testing/team-fixtures'

import { NewSquadSheet } from './new-squad-sheet'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

function renderSheet(team = marketingTeam()) {
  const onClose = vi.fn()
  const onCreated = vi.fn()
  renderWithProviders(
    <NewSquadSheet
      companyId="c1"
      team={team}
      onClose={onClose}
      onCreated={onCreated}
    />,
  )
  return { onClose, onCreated, panel: screen.getByRole('complementary') }
}

describe('NewSquadSheet', () => {
  beforeEach(() => post.mockReset())

  it('equipe fixa, quem entra só da equipe, prévia do líder e cria', async () => {
    post.mockResolvedValueOnce({ data: { id: 's9' } })
    const { onCreated, panel } = renderSheet()

    expect(within(panel).getByText('Novo squad')).toBeDefined()
    const team = within(panel).getByLabelText('Equipe') as HTMLInputElement
    expect(team.value).toBe('Marketing')
    expect(team.readOnly).toBe(true)
    expect(within(panel).getByText('Quem entra')).toBeDefined()
    // os 4 do Lançamentos e o Kim do Conteúdo; ninguém de fora da equipe
    const members = within(panel).getAllByRole('checkbox')
    expect(members).toHaveLength(5)
    expect(
      within(panel).getByRole('checkbox', { name: /Kim · vem de Conteúdo/ }),
    ).toBeDefined()
    expect(
      within(panel).getByRole('checkbox', {
        name: /Vera · vem de Lançamentos/,
      }),
    ).toBeDefined()
    expect(
      within(panel).getByText('Pode criar vazio e contratar depois.'),
    ).toBeDefined()
    expect(within(panel).queryByText(/Líder automático/)).toBeNull()

    // Kim não lidera: sem prévia; Iara lidera; Vera (Elite) passa na frente
    fireEvent.click(
      within(panel).getByRole('checkbox', { name: /Kim · vem de Conteúdo/ }),
    )
    expect(within(panel).queryByText(/Líder automático/)).toBeNull()
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^Iara/ }))
    expect(
      within(panel).getByText(
        'Líder automático: Iara, maior rank que pode liderar.',
      ),
    ).toBeDefined()
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^Vera/ }))
    expect(
      within(panel).getByText(
        'Líder automático: Vera, maior rank que pode liderar.',
      ),
    ).toBeDefined()
    // desmarcar volta
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^Vera/ }))
    expect(
      within(panel).getByText(
        'Líder automático: Iara, maior rank que pode liderar.',
      ),
    ).toBeDefined()

    expect(within(panel).getByText('Limite do mês')).toBeDefined()
    expect(within(panel).getByText('· opcional')).toBeDefined()
    expect(
      within(panel).getByText(
        'Sem limite próprio, o squad usa o limite da empresa.',
      ),
    ).toBeDefined()

    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: '  Squad Mídia paga ' },
    })
    fireEvent.change(within(panel).getByLabelText(/Limite do mês/), {
      target: { value: '80' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('s9'))
    expect(post).toHaveBeenCalledWith('/companies/c1/squads', {
      teamId: 't1',
      name: 'Squad Mídia paga',
      memberIds: ['a4', 'a5'],
      monthlyLimitUsd: 80,
    })
  })

  it('pode criar vazio e sem limite', async () => {
    post.mockResolvedValueOnce({ data: { id: 's9' } })
    const { onCreated, panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad Busca' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/companies/c1/squads', {
      teamId: 't1',
      name: 'Squad Busca',
      memberIds: [],
      monthlyLimitUsd: null,
    })
  })

  it('nome vazio e limite inválido não mandam nada', () => {
    const { panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText(/Limite do mês/), {
      target: { value: 'abc' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    expect(within(panel).getByText('Informe o nome do squad.')).toBeDefined()
    expect(within(panel).getByText('Informe o valor em US$.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
    // digitar limpa os erros
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad X' },
    })
    fireEvent.change(within(panel).getByLabelText(/Limite do mês/), {
      target: { value: '' },
    })
    expect(within(panel).queryByText('Informe o nome do squad.')).toBeNull()
    expect(within(panel).queryByText('Informe o valor em US$.')).toBeNull()
  })

  it('409 squad_name_taken: a mensagem da API no nome', async () => {
    post.mockRejectedValueOnce(apiError(409, 'squad_name_taken'))
    const { onCreated, panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad Lançamentos' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    const name = within(panel).getByLabelText('Nome do squad')
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'))
    expect(
      document.getElementById(name.getAttribute('aria-describedby')!)!
        .textContent,
    ).toBe('mensagem da API')
    expect(onCreated).not.toHaveBeenCalled()
    fireEvent.change(name, { target: { value: 'Squad Outro' } })
    expect(name.getAttribute('aria-invalid')).toBeNull()
  })

  it('409 sem mensagem da API: o texto do código', async () => {
    post.mockRejectedValueOnce(
      apiError(409, 'squad_name_taken', {}, { message: '' }),
    )
    const { panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad Lançamentos' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    expect(
      await within(panel).findByText('Já existe um squad com esse nome.'),
    ).toBeDefined()
  })

  it('422 limit_above_company: a mensagem da API no limite', async () => {
    post.mockRejectedValueOnce(apiError(422, 'limit_above_company'))
    const { panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad X' },
    })
    fireEvent.change(within(panel).getByLabelText(/Limite do mês/), {
      target: { value: '9000' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    const limit = within(panel).getByLabelText(/Limite do mês/)
    await waitFor(() => expect(limit.getAttribute('aria-invalid')).toBe('true'))
    expect(within(panel).getByText('mensagem da API')).toBeDefined()
  })

  it('422 squad_other_team: a mensagem da API no topo', async () => {
    post.mockRejectedValueOnce(apiError(422, 'squad_other_team'))
    const { panel } = renderSheet()
    fireEvent.change(within(panel).getByLabelText('Nome do squad'), {
      target: { value: 'Squad X' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: 'Criar squad' }))
    expect(await within(panel).findByText('mensagem da API')).toBeDefined()
    expect(
      within(panel)
        .getByLabelText('Nome do squad')
        .getAttribute('aria-invalid'),
    ).toBeNull()
  })

  it('equipe sem agentes', () => {
    const { panel, onClose } = renderSheet(marketingTeam([]))
    expect(within(panel).getByText('Ninguém nesta equipe ainda.')).toBeDefined()
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalled()
  })
})
