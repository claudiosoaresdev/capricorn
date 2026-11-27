import { describe, expect, it } from 'vitest'

import type { HireProposal } from '@capricorn/agents'

import { createProposeHireTool, PROPOSAL_SENT } from './propose-hire.tool.js'

const recording = () => {
  const seen: HireProposal[] = []
  return { seen, tool: createProposeHireTool((p) => seen.push(p)) }
}

describe('createProposeHireTool', () => {
  it('describes the tool with the flat MCP input', () => {
    const { tool } = recording()
    expect(tool.description).toContain('contratação')
    expect(Object.keys(tool.inputSchema.shape)).toEqual([
      'roleId',
      'squadId',
      'newSquadName',
      'reason',
    ])
  })

  it('existing squad becomes { squad: { id } } and calls onProposal', async () => {
    const { seen, tool } = recording()
    expect(
      await tool.execute({
        roleId: 'marketing.copywriter',
        squadId: 's1',
        reason: 'Falta redator',
      }),
    ).toBe(PROPOSAL_SENT)
    expect(PROPOSAL_SENT).toBe(
      'Pedido de contratação enviado para o Sua vez. A contratação só acontece se uma pessoa aprovar.',
    )
    expect(seen).toEqual([
      {
        roleId: 'marketing.copywriter',
        squad: { id: 's1' },
        reason: 'Falta redator',
      },
    ])
  })

  it('new squad becomes { squad: { newName } }', async () => {
    const { seen, tool } = recording()
    await tool.execute({
      roleId: 'marketing.copywriter',
      newSquadName: ' Lançamento ',
      reason: 'Falta redator',
    })
    expect(seen[0]?.squad).toEqual({ newName: 'Lançamento' })
  })

  it('no squad or both: returns the error as text and does not propose', async () => {
    const { seen, tool } = recording()
    const base = { roleId: 'marketing.copywriter', reason: 'Falta redator' }
    const none = await tool.execute(base)
    const both = await tool.execute({
      ...base,
      squadId: 's1',
      newSquadName: 'Novo',
    })
    expect(none).toMatch(/^Pedido não enviado: /)
    expect(both).toMatch(/^Pedido não enviado: /)
    expect(seen).toEqual([])
  })

  it('invalid proposal returns the validation error as text', async () => {
    const { seen, tool } = recording()
    const output = await tool.execute({
      roleId: 'marketing.copywriter',
      squadId: 's1',
      reason: '   ',
    })
    expect(output).toMatch(/^Pedido não enviado: /)
    expect(seen).toEqual([])
  })
})
