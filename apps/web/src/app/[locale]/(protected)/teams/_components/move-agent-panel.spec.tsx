import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'
import { marketingTeam, teamSquad } from '@/testing/team-fixtures'

import { MoveAgentPanel } from './move-agent-panel'

vi.mock('@/lib/api/client', () => ({ api: { patch: vi.fn() } }))
const patch = vi.mocked(api.patch)

function renderPanel(
  props: {
    agentId?: string | null
    fromSquadId?: string | null
    targetSquadId?: string
  },
  team = marketingTeam(),
) {
  const onClose = vi.fn()
  renderWithProviders(
    <MoveAgentPanel
      companyId="c1"
      team={team}
      agentId={props.agentId ?? null}
      fromSquadId={props.fromSquadId ?? null}
      targetSquadId={props.targetSquadId}
      onClose={onClose}
    />,
  )
  return { onClose, panel: screen.getByRole('complementary') }
}

const radio = (panel: HTMLElement, name: RegExp) =>
  within(panel).getByRole('radio', { name })

describe('MoveAgentPanel', () => {
  beforeEach(() => patch.mockReset())

  it('pelo menu do membro: só squads da mesma equipe, o atual desligado', async () => {
    patch.mockResolvedValueOnce({ data: { id: 'a3' } })
    const { onClose, panel } = renderPanel({ agentId: 'a3' })

    expect(within(panel).getByText('Mover agente')).toBeDefined()
    expect(within(panel).getByRole('heading', { name: 'Kim' })).toBeDefined()
    expect(
      within(panel).getByText('Designer de criativos · hoje em Lançamentos'),
    ).toBeDefined()
    expect(within(panel).queryByText('Quem mover')).toBeNull()
    expect(
      within(panel).getByText('Mover para · squads de Marketing'),
    ).toBeDefined()
    const content = radio(panel, /^Squad Conteúdo/)
    expect(content.getAttribute('aria-checked')).toBe('true')
    expect(within(panel).getByText('sem líder · 1 agente')).toBeDefined()
    const current = radio(panel, /^Squad Lançamentos/) as HTMLButtonElement
    expect(current.disabled).toBe(true)
    expect(within(panel).getByText('squad atual')).toBeDefined()
    expect(
      within(panel).getByText(
        'Só squads da mesma equipe. Para mudar de setor, contrate na outra equipe.',
      ),
    ).toBeDefined()
    expect(within(panel).queryByText(/em andamento/)).toBeNull()

    fireEvent.click(within(panel).getByRole('button', { name: 'Mover Kim' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a3', {
      squadId: 's2',
    })
  })

  it('mover o líder do squad avisa quem passa a liderar lá (Paper 8b)', () => {
    const { panel } = renderPanel({ agentId: 'a1' })
    expect(
      within(panel).getByText(
        'Vera lidera o Lançamentos. Lá o líder passa a ser o de maior rank que pode liderar.',
      ),
    ).toBeDefined()
  })

  it('quem não lidera não vê o aviso do líder', () => {
    const { panel } = renderPanel({ agentId: 'a3' })
    expect(within(panel).queryByText(/lidera o/)).toBeNull()
  })

  it('agente trabalhando: as tarefas em andamento terminam aqui', () => {
    const { panel } = renderPanel({ agentId: 'a2' })
    expect(
      within(panel).getByText(
        'Dante tem 1 tarefa em andamento. As tarefas em andamento terminam aqui; as novas vêm do Conteúdo.',
      ),
    ).toBeDefined()
  })

  it('"Mover agente" do rodapé: escolhe quem, entre os do squad aberto', async () => {
    patch.mockResolvedValueOnce({ data: { id: 'a4' } })
    const { panel } = renderPanel({ fromSquadId: 's1' })
    expect(within(panel).getByText('Quem mover')).toBeDefined()
    const who = within(panel).getByRole('radiogroup', { name: 'Quem mover' })
    expect(within(who).getAllByRole('radio')).toHaveLength(4)
    expect(radio(who, /^Vera/).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(radio(who, /^Iara/))
    expect(within(panel).getByRole('heading', { name: 'Iara' })).toBeDefined()
    fireEvent.click(within(panel).getByRole('button', { name: 'Mover Iara' }))
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a4', {
        squadId: 's2',
      }),
    )
  })

  it('"Mover alguém para cá": o destino vem marcado e escolhe entre os outros squads', () => {
    const { panel } = renderPanel({ targetSquadId: 's2' })
    const who = within(panel).getByRole('radiogroup', { name: 'Quem mover' })
    // os 4 do Lançamentos; o Kim do Conteúdo já está lá
    expect(within(who).getAllByRole('radio')).toHaveLength(4)
    expect(radio(panel, /^Squad Conteúdo/).getAttribute('aria-checked')).toBe(
      'true',
    )
  })

  it('trocar de agente acerta o destino (o squad atual fica desligado)', () => {
    const media = teamSquad({
      id: 's3',
      name: 'Squad Mídia',
      leader: { id: 'a1', name: 'Vera', rank: 'elite' },
      agents: [],
    })
    const { panel } = renderPanel(
      { targetSquadId: 's3' },
      marketingTeam([teamSquad(), marketingTeam().squads[1]!, media]),
    )
    expect(radio(panel, /^Squad Mídia/).getAttribute('aria-checked')).toBe(
      'true',
    )
    expect(within(panel).getByText('líder Vera · 0 agentes')).toBeDefined()
    // Vera (Lançamentos) para o Conteúdo; depois escolher o Kim do Conteúdo
    fireEvent.click(radio(panel, /^Squad Conteúdo/))
    const who = within(panel).getByRole('radiogroup', { name: 'Quem mover' })
    fireEvent.click(radio(who, /Conteúdo$/))
    expect(
      radio(panel, /^Squad Lançamentos/).getAttribute('aria-checked'),
    ).toBe('true')
    expect(
      (radio(panel, /^Squad Conteúdo/) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('do squad aberto (Conteúdo): o destino padrão é o outro squad', () => {
    const { panel } = renderPanel({ fromSquadId: 's2' })
    expect(
      radio(panel, /^Squad Lançamentos/).getAttribute('aria-checked'),
    ).toBe('true')
    expect(within(panel).getByText('líder Vera · 4 agentes')).toBeDefined()
  })

  it('agente sem função: só "hoje em {squad}"', () => {
    const team = marketingTeam()
    const squads = [
      team.squads[0]!,
      {
        ...team.squads[1]!,
        agents: [{ ...team.squads[1]!.agents[0]!, roleTitle: null }],
      },
    ]
    const { panel } = renderPanel({ agentId: 'a5' }, marketingTeam(squads))
    expect(within(panel).getByText('hoje em Conteúdo')).toBeDefined()
  })

  it('sem outro squad na equipe: nada a fazer', () => {
    const { panel } = renderPanel(
      { agentId: 'a3' },
      marketingTeam([teamSquad()]),
    )
    const submit = within(panel).getByRole('button', { name: 'Mover Kim' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.submit(submit.closest('form')!)
    expect(patch).not.toHaveBeenCalled()
  })

  it('squad aberto vazio: ninguém para mover', () => {
    const { panel } = renderPanel(
      { fromSquadId: 's2' },
      marketingTeam([teamSquad(), { ...teamSquad({ id: 's2' }), agents: [] }]),
    )
    expect(within(panel).getByText('Ninguém para mover.')).toBeDefined()
    expect(
      (
        within(panel).getByRole('button', {
          name: 'Mover',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('erro da API no topo; salvando', async () => {
    patch.mockRejectedValueOnce(apiError(422, 'squad_other_team'))
    const { onClose, panel } = renderPanel({ agentId: 'a3' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Mover Kim' }))
    expect(await within(panel).findByText('mensagem da API')).toBeDefined()
    expect(onClose).not.toHaveBeenCalled()
    patch.mockImplementationOnce(() => new Promise(() => {}))
    fireEvent.click(within(panel).getByRole('button', { name: 'Mover Kim' }))
    expect(
      await within(panel).findByRole('button', { name: 'Salvando…' }),
    ).toBeDefined()
  })
})
