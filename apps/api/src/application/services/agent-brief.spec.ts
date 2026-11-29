import { describe, expect, it } from 'vitest'

import {
  agentBriefSchema,
  buildAgentInstructions,
  findCatalogRole,
  type Personality,
} from '@capricorn/agents'
import type { AgentDetailRecord } from '@capricorn/database'

import type { TeamView } from '../use-cases/team-view.js'
import {
  type BriefRole,
  buildBrief,
  planningOf,
  squadLeaderNameOf,
} from './agent-brief.js'

const personality: Personality = {
  tone: 'warm',
  pace: 'concise',
  stance: 'cautious',
  reporting: 'bullets',
  blurb: 'Calorosa e direta ao ponto.',
}

const strategist = findCatalogRole('marketing.campaign-strategist') as BriefRole

const iara = (
  overrides: Partial<AgentDetailRecord> = {},
): AgentDetailRecord => ({
  id: 'agent-iara',
  companyId: 'acme',
  name: 'Iara',
  nameKey: 'iara',
  rank: 'recruit',
  rankLocked: false,
  iconFace: 3,
  iconScheme: 'b',
  sector: 'marketing',
  roleId: strategist.id,
  personality,
  modelId: 'haiku-5.5',
  workModelId: 'haiku-5.5',
  squadId: 'squad-1',
  squadName: 'Lançamentos',
  teamSector: 'marketing',
  hiredAt: new Date('2026-11-27T10:00:00Z'),
  hiredByUserId: 'user-ana',
  memoryProfile: null,
  memoryProfileUpdatedAt: null,
  ...overrides,
})

describe('buildBrief', () => {
  it('builds the hired agent brief from the record and its role', () => {
    const profile = { company: ['Vende café'], people: ['Ana'], work: [] }

    const brief = buildBrief(iara({ memoryProfile: profile }), strategist)

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief).toEqual({
      agentId: 'agent-iara',
      name: 'Iara',
      roleId: strategist.id,
      roleTitle: strategist.title,
      sector: 'marketing',
      responsibilities: strategist.responsibilities,
      personality,
      rank: 'recruit',
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadName: 'Lançamentos',
      squadLeaderName: null,
      profile,
    })
  })

  it('brief falls back to defaultModelFor when stored model is above rank', () => {
    const brief = buildBrief(
      iara({ rank: 'operator', modelId: 'opus-5.5', workModelId: 'opus-5.5' }),
      strategist,
    )

    expect(brief.modelId).toBe('sonnet-5.5')
    expect(brief.workModelId).toBe('sonnet-5.5')
  })

  it('falls back to defaultModelFor when no model is stored or it is unknown', () => {
    const brief = buildBrief(
      iara({ rank: 'elite', modelId: null, workModelId: 'gpt-9' }),
      strategist,
    )

    expect(brief.modelId).toBe('opus-5.5')
    expect(brief.workModelId).toBe('opus-5.5')
  })

  it('keeps each stored model the rank allows', () => {
    const brief = buildBrief(
      iara({ rank: 'elite', modelId: 'sonnet-5.5', workModelId: 'haiku-5.5' }),
      strategist,
    )

    expect(brief.modelId).toBe('sonnet-5.5')
    expect(brief.workModelId).toBe('haiku-5.5')
  })

  it('Capri: no personality, no squad, empty profile', () => {
    const brief = buildBrief(
      iara({
        id: 'agent-capri',
        name: 'Capri',
        rank: 'legend',
        roleId: 'board.director',
        sector: 'board',
        personality: null,
        modelId: 'sonnet-5.5',
        workModelId: 'sonnet-5.5',
        squadId: null,
        squadName: null,
        teamSector: null,
      }),
      findCatalogRole('board.director') as BriefRole,
    )

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief).toMatchObject({
      roleId: 'board.director',
      sector: 'board',
      personality: null,
      squadName: null,
      squadLeaderName: null,
      modelId: 'sonnet-5.5',
      profile: { company: [], people: [], work: [] },
    })
    expect(buildAgentInstructions(brief)).toContain(
      'Você é a Capri, agente da Diretoria do Capricorn.',
    )
  })

  it('without a role (removed), keeps the stored role id and sector with a generic title', () => {
    const brief = buildBrief(iara(), null)

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief).toMatchObject({
      roleId: strategist.id,
      roleTitle: 'Agente',
      sector: 'marketing',
      responsibilities: [],
    })
  })

  it('without a role nor stored role/sector, uses the team sector or the board', () => {
    expect(
      buildBrief(iara({ roleId: null, sector: null }), null),
    ).toMatchObject({ roleId: 'none', sector: 'marketing' })
    expect(
      buildBrief(iara({ roleId: null, sector: null, teamSector: null }), null),
    ).toMatchObject({ roleId: 'none', sector: 'board' })
  })

  it('carries hiring only when given', () => {
    const hiring = {
      roles: [
        { id: 'technology.qa', title: 'QA', sector: 'technology' as const },
      ],
      squads: [{ id: 'squad-1', name: 'Core', sector: 'technology' as const }],
    }

    const brief = buildBrief(iara(), strategist, { hiring })

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief.hiring).toEqual(hiring)
    expect(buildBrief(iara(), strategist)).not.toHaveProperty('hiring')
  })

  it('carries the squad leader name and planning when given', () => {
    const planning = {
      squads: [
        {
          id: 'squad-1',
          name: 'Lançamentos',
          sector: 'marketing' as const,
          leaderName: 'Iara',
        },
      ],
    }

    const brief = buildBrief(iara(), strategist, {
      squadLeaderName: 'Iara',
      planning,
    })

    expect(agentBriefSchema.parse(brief)).toEqual(brief)
    expect(brief.squadLeaderName).toBe('Iara')
    expect(brief.planning).toEqual(planning)
    expect(buildAgentInstructions(brief)).toContain(
      'Você lidera o squad Lançamentos.',
    )
    expect(buildBrief(iara(), strategist)).not.toHaveProperty('planning')
  })
})

const views: TeamView[] = [
  {
    id: 'team-mkt',
    sector: 'marketing',
    label: 'Marketing',
    squads: [
      {
        id: 'squad-1',
        name: 'Lançamentos',
        leader: { id: 'agent-iara', name: 'Iara', rank: 'operator' },
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: new Date('2026-11-01T00:00:00Z'),
        agents: [],
      },
      {
        id: 'squad-2',
        name: 'Social',
        leader: null,
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: new Date('2026-11-02T00:00:00Z'),
        agents: [],
      },
    ],
  },
  { id: 'team-tech', sector: 'technology', label: 'Tecnologia', squads: [] },
]

describe('squadLeaderNameOf', () => {
  it('is the effective leader of the squad, or null', () => {
    expect(squadLeaderNameOf(views, 'squad-1')).toBe('Iara')
    expect(squadLeaderNameOf(views, 'squad-2')).toBeNull()
    expect(squadLeaderNameOf(views, 'squad-x')).toBeNull()
    expect(squadLeaderNameOf(views, null)).toBeNull()
  })
})

describe('planningOf', () => {
  it('lists every squad of the company with its sector and leader', () => {
    expect(planningOf(views)).toEqual({
      squads: [
        {
          id: 'squad-1',
          name: 'Lançamentos',
          sector: 'marketing',
          leaderName: 'Iara',
        },
        {
          id: 'squad-2',
          name: 'Social',
          sector: 'marketing',
          leaderName: null,
        },
      ],
    })
  })
})
