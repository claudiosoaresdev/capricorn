import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { hireRole } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { marketingTeam, technologyTeam } from '@/testing/team-fixtures'

import { NewTeamDialog } from './new-team-dialog'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const roles = [
  hireRole({ id: 'hr.recruiter', sector: 'hr', title: 'Recrutador' }),
  hireRole({ id: 'hr.people', sector: 'hr', title: 'Analista de pessoas' }),
  hireRole({ id: 'fin.cfo', sector: 'finance', title: 'Controller' }),
]

function renderPanel(teams = [marketingTeam(), technologyTeam()]) {
  const onClose = vi.fn()
  renderWithProviders(
    <NewTeamDialog companyId="c1" teams={teams} onClose={onClose} />,
  )
  return { onClose, panel: screen.getByRole('complementary') }
}

describe('NewTeamDialog', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    get.mockResolvedValue({ data: { roles } })
  })

  it('setor que já tem equipe fica desligado; cria a do setor marcado', async () => {
    post.mockResolvedValueOnce({ data: marketingTeam([]) })
    const { onClose, panel } = renderPanel()

    expect(within(panel).getByText('Nova equipe')).toBeDefined()
    expect(
      within(panel).getByRole('heading', { name: 'Qual setor?' }),
    ).toBeDefined()
    expect(
      within(panel).getByText(
        'Cada equipe é um setor. Setor que já tem equipe fica desligado.',
      ),
    ).toBeDefined()
    const marketing = within(panel).getByRole('radio', { name: /^Marketing/ })
    expect((marketing as HTMLButtonElement).disabled).toBe(true)
    expect(marketing.closest('label')!.textContent).toContain(
      'Já existe uma equipe de Marketing.',
    )
    expect(
      (
        within(panel).getByRole('radio', {
          name: /^Tecnologia/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    // o primeiro livre vem marcado
    const finance = within(panel).getByRole('radio', { name: /^Financeiro/ })
    expect(finance.getAttribute('aria-checked')).toBe('true')
    expect(await within(panel).findByText('Funções: Controller')).toBeDefined()
    expect(
      within(panel).getByText(
        'A equipe nasce vazia. Depois crie um squad e contrate.',
      ),
    ).toBeDefined()

    fireEvent.click(within(panel).getByRole('radio', { name: /^RH/ }))
    expect(
      within(panel).getByText('Funções: Recrutador, Analista de pessoas'),
    ).toBeDefined()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Criar equipe de RH' }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/companies/c1/teams', { sector: 'hr' })
  })

  it('409 team_exists vira "Já existe uma equipe de {setor}."', async () => {
    post.mockRejectedValueOnce(apiError(409, 'team_exists'))
    const { onClose, panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Criar equipe de Financeiro' }),
    )
    expect((await within(panel).findByRole('alert')).textContent).toBe(
      'Já existe uma equipe de Financeiro.',
    )
    expect(onClose).not.toHaveBeenCalled()
    // trocar de setor limpa o erro
    fireEvent.click(within(panel).getByRole('radio', { name: /^Produto/ }))
    expect(within(panel).queryByRole('alert')).toBeNull()
  })

  it('outro erro: a mensagem da API acima dos setores', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Criar equipe de Financeiro' }),
    )
    expect(await within(panel).findByText('mensagem da API')).toBeDefined()
  })

  it('falha sem mensagem da API: o texto genérico', async () => {
    post.mockRejectedValueOnce(new Error('x'))
    const { panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Criar equipe de Financeiro' }),
    )
    expect(
      await within(panel).findByText('Algo deu errado. Tente de novo.'),
    ).toBeDefined()
  })

  it('todos os setores com equipe: nada para criar', () => {
    const all = (
      ['technology', 'marketing', 'finance', 'hr', 'product'] as const
    ).map((sector) => ({ ...technologyTeam([]), id: sector, sector }))
    const { onClose, panel } = renderPanel(all)
    expect(
      within(panel).getByText('Todos os setores já têm equipe.'),
    ).toBeDefined()
    const submit = within(panel).getByRole('button', { name: 'Criar equipe' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.submit(submit.closest('form')!)
    expect(post).not.toHaveBeenCalled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('salvando: o botão mostra "Salvando…"', async () => {
    post.mockImplementationOnce(() => new Promise(() => {}))
    const { panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Criar equipe de Financeiro' }),
    )
    expect(
      await within(panel).findByRole('button', { name: 'Salvando…' }),
    ).toBeDefined()
  })
})
