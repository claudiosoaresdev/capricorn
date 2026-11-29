import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { Team } from '@/lib/api/types'
import { apiError } from '@/testing/api-error'
import { fullstack, hireDraw, strategist } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { SquadStep } from './squad-step'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const squadBase = {
  leaderMode: 'auto',
  leaderSetByName: null,
  createdByName: null,
  createdAt: '2026-10-12T12:00:00.000Z',
} as const

const noLeader: Team[] = [
  {
    id: 't1',
    sector: 'marketing',
    label: 'Marketing',
    squads: [
      {
        ...squadBase,
        id: 's1',
        name: 'Squad Conteúdo',
        leader: null,
        agents: [],
      },
      {
        ...squadBase,
        id: 's2',
        name: 'Squad Busca',
        // líder fora da lista de agentes: rosto pelo id
        leader: { id: 'a5', name: 'Bento', rank: 'specialist' },
        agents: [],
      },
    ],
  },
]

const handlers = () => ({
  onBack: vi.fn(),
  onHired: vi.fn(),
  onNameTaken: vi.fn(),
})

function renderStep(role = strategist, on = handlers(), searchParams?: string) {
  renderWithProviders(
    <SquadStep companyId="c1" role={role} draw={hireDraw('Iara')} {...on} />,
    { searchParams },
  )
  return on
}

describe('SquadStep', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('carregando: aviso e botão travado', () => {
    get.mockReturnValue(new Promise(() => {}))
    renderStep()
    expect(screen.getByRole('status').textContent).toContain('Carregando')
    const hire = screen.getByRole('button', { name: 'Contratar Iara' })
    expect(hire.hasAttribute('disabled')).toBe(true)
  })

  it('vindo de "Contratar para o squad" (?squad=), o squad já vem escolhido', async () => {
    get.mockResolvedValue({ data: { teams: noLeader } })
    renderStep(strategist, handlers(), '?squad=s2')
    const busca = await screen.findByRole('radio', { name: /Squad Busca/ })
    expect(busca.getAttribute('aria-checked')).toBe('true')
  })

  it('?squad= de outro setor: fica o primeiro squad', async () => {
    get.mockResolvedValue({ data: { teams: noLeader } })
    renderStep(strategist, handlers(), '?squad=zzz')
    const first = await screen.findByRole('radio', { name: /Squad Conteúdo/ })
    expect(first.getAttribute('aria-checked')).toBe('true')
  })

  it('falha ao carregar as equipes e tenta de novo', async () => {
    get.mockRejectedValueOnce(apiError(500, 'x'))
    get.mockResolvedValueOnce({ data: { teams: noLeader } })
    renderStep()
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(
      screen
        .getByRole('button', { name: /Contratar|Criar squad/ })
        .hasAttribute('disabled'),
    ).toBe(true)
    fireEvent.click(retry)
    expect(
      await screen.findByRole('radio', { name: /Squad Conteúdo/ }),
    ).toBeDefined()
  })

  it('squad sem líder e novo squad: nome obrigatório, nome em uso e outros erros', async () => {
    get.mockResolvedValue({ data: { teams: noLeader } })
    const on = renderStep()
    const first = await screen.findByRole('radio', { name: /Squad Conteúdo/ })
    expect(first.textContent).toContain('sem líder · nenhum agente')
    expect(
      screen.getByRole('radio', { name: /Squad Busca/ }).textContent,
    ).toContain('líder · nenhum agente')
    // clicar de novo no escolhido não tira a escolha
    fireEvent.click(first)
    expect(first.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(
      screen.getByRole('radio', { name: 'Novo squad em Marketing' }),
    )
    expect(screen.getByText('—')).toBeDefined()
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )
    expect(await screen.findByText('Dê um nome ao squad.')).toBeDefined()
    expect(
      screen.getByLabelText('Nome do squad').getAttribute('aria-invalid'),
    ).toBe('true')
    expect(post).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nome do squad'), {
      target: { value: 'Squad Conteúdo' },
    })
    expect(screen.getByText('Squad Conteúdo (novo)')).toBeDefined()
    post.mockRejectedValueOnce(apiError(409, 'squad_name_taken'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )
    expect(
      await screen.findByText('Já existe um squad com esse nome.'),
    ).toBeDefined()

    post.mockRejectedValueOnce(apiError(500, 'x'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )
    expect(await screen.findByRole('alert')).toBeDefined()
    expect(screen.queryByText('Já existe um squad com esse nome.')).toBeNull()

    post.mockRejectedValueOnce(apiError(409, 'name_taken'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )
    await waitFor(() => expect(on.onNameTaken).toHaveBeenCalled())

    post.mockResolvedValueOnce({
      data: { agent: { id: 'a1', name: 'Iara', squadId: 's9' } },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar squad e contratar' }),
    )
    await waitFor(() =>
      expect(on.onHired).toHaveBeenCalledWith(
        { id: 'a1', name: 'Iara', squadId: 's9' },
        'Squad Conteúdo',
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(on.onBack).toHaveBeenCalled()
  })

  it('setor sem squad e função que não lidera: sem o aviso de liderança', async () => {
    get.mockResolvedValue({ data: { teams: [] } })
    renderStep({ ...fullstack, canLeadSquad: false })
    expect(
      await screen.findByText('Tecnologia ainda não tem squad'),
    ).toBeDefined()
    expect(screen.queryByText(/vai liderar/)).toBeNull()
  })

  it('setor sem squad e função que lidera: avisa quem vai liderar', async () => {
    get.mockResolvedValue({ data: { teams: [] } })
    renderStep(fullstack)
    expect(
      await screen.findByText(
        'Iara vai liderar: é a única pessoa do squad e a função pode liderar.',
      ),
    ).toBeDefined()
  })
})
