import { describe, expect, it } from 'vitest'

import { agentBriefSchema, buildAgentInstructions } from '@capricorn/agents'

import { capriBrief } from './agent-brief.js'

describe('capriBrief', () => {
  it('builds a valid Capri brief from the stored agent', () => {
    const brief = capriBrief({ id: 'agent-capri', name: 'Capri' })

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief).toMatchObject({
      agentId: 'agent-capri',
      name: 'Capri',
      roleId: 'board.director',
      sector: 'board',
      rank: 'legend',
      modelId: 'sonnet-5.5',
      workModelId: 'sonnet-5.5',
      personality: null,
      squadName: null,
      profile: { company: [], people: [], work: [] },
    })
    expect(buildAgentInstructions(brief)).toContain(
      'Você é a Capri, agente da Diretoria do Capricorn.',
    )
  })
})
