import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'
import {
  agentCard,
  docsSquad,
  marketingTeam,
  teamSquad,
} from '@/testing/team-fixtures'

import { ChangeLeaderPanel } from './change-leader-panel'

vi.mock('@/lib/api/client', () => ({ api: { put: vi.fn() } }))
const put = vi.mocked(api.put)

function renderPanel(squad = teamSquad()) {
  const onClose = vi.fn()
  renderWithProviders(
    <ChangeLeaderPanel companyId="c1" squad={squad} onClose={onClose} />,
  )
  return { onClose, panel: screen.getByRole('complementary') }
}

const radio = (panel: HTMLElement, name: RegExp) =>
  within(panel).getByRole('radio', { name })

describe('ChangeLeaderPanel', () => {
  beforeEach(() => put.mockReset())

  it('automático marcado, quem não lidera desligado; escolher Recruta avisa e define', async () => {
    put.mockResolvedValueOnce({ data: marketingTeam() })
    const { onClose, panel } = renderPanel()

    expect(within(panel).getByText('Líder · Squad Lançamentos')).toBeDefined()
    expect(
      within(panel).getByRole('heading', { name: 'Quem lidera?' }),
    ).toBeDefined()
    expect(
      within(panel).getByText(
        'O líder recebe as tarefas do squad e distribui entre os agentes.',
      ),
    ).toBeDefined()
    const auto = radio(panel, /^Automático/)
    expect(auto.getAttribute('aria-checked')).toBe('true')
    expect(
      within(panel).getByText('Maior rank que pode liderar. Hoje: Vera.'),
    ).toBeDefined()
    expect(within(panel).getByText('Ou escolher')).toBeDefined()
    expect(radio(panel, /^Vera.*atual/)).toBeDefined()
    const dante = radio(panel, /^Dante/) as HTMLButtonElement
    expect(dante.disabled).toBe(true)
    expect(
      within(panel).getByText('Redator (copy) · função não lidera'),
    ).toBeDefined()
    expect((radio(panel, /^Kim/) as HTMLButtonElement).disabled).toBe(true)
    expect(within(panel).queryByText(/é Recruta/)).toBeNull()

    fireEvent.click(radio(panel, /^Iara/))
    expect(
      within(panel).getByText(
        'Iara é Recruta. Ela vai liderar, mas só lê o projeto até subir de rank.',
      ),
    ).toBeDefined()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Definir líder' }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s1/leader', {
      mode: 'manual',
      agentId: 'a4',
    })
  })

  it('líder escolhido vem marcado; voltar ao automático manda mode auto', async () => {
    put.mockResolvedValueOnce({ data: marketingTeam() })
    const squad = teamSquad({
      leader: { id: 'a4', name: 'Iara', rank: 'recruit' },
      leaderMode: 'manual',
      leaderSetByName: 'Ana',
    })
    const { onClose, panel } = renderPanel(squad)
    expect(radio(panel, /^Iara.*atual/).getAttribute('aria-checked')).toBe(
      'true',
    )
    fireEvent.click(radio(panel, /^Automático/))
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Definir líder' }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s1/leader', {
      mode: 'auto',
    })
  })

  it('ninguém pode liderar e agente sem função', () => {
    const squad = teamSquad({
      leader: null,
      agents: [agentCard({ id: 'x', name: 'Nyx', roleTitle: null })],
    })
    const { panel } = renderPanel(squad)
    expect(
      within(panel).getByText('Maior rank que pode liderar. Hoje: ninguém.'),
    ).toBeDefined()
    expect(within(panel).getByText('função não lidera')).toBeDefined()
  })

  it('rodapé fixo: o corpo rola e as ações ficam sempre visíveis', () => {
    const { panel } = renderPanel()
    const footer = panel.querySelector(
      '[data-slot=action-panel-footer]',
    ) as HTMLElement
    expect(footer.className).toContain('sticky')
    expect(footer.className).toContain('bottom-0')
    expect(footer.className).toContain('bg-surface')
    expect(
      within(footer).getByRole('button', { name: 'Definir líder' }),
    ).toBeDefined()
    expect(panel.className).toContain('lg:sticky')
    expect(panel.className).toContain('lg:h-[calc(100svh-3.5rem)]')
    const body = footer.previousElementSibling as HTMLElement
    expect(body.className).toContain('overflow-y-auto')
  })

  it('manual sem líder válido: começa no automático', () => {
    const { panel } = renderPanel({
      ...docsSquad,
      leader: null,
      leaderMode: 'manual',
    })
    expect(radio(panel, /^Automático/).getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('erro da API aparece no topo e o painel fica', async () => {
    put.mockRejectedValueOnce(apiError(422, 'role_cannot_lead'))
    const { onClose, panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Definir líder' }),
    )
    expect(await within(panel).findByText('mensagem da API')).toBeDefined()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('salvando', async () => {
    put.mockImplementationOnce(() => new Promise(() => {}))
    const { panel } = renderPanel()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Definir líder' }),
    )
    expect(
      await within(panel).findByRole('button', { name: 'Salvando…' }),
    ).toBeDefined()
  })
})
