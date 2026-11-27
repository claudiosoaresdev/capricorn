import { describe, expect, it } from 'vitest'

import { findCatalogRole, ROLE_CATALOG, squadLeader } from './roles'
import { HIRING_SECTORS } from './sectors'

const SPEC_IDS = [
  'technology.software-architect',
  'technology.fullstack-dev',
  'technology.frontend-dev',
  'technology.qa',
  'technology.devops',
  'marketing.campaign-strategist',
  'marketing.copywriter',
  'marketing.creative-designer',
  'marketing.paid-media-analyst',
  'finance.financial-analyst',
  'finance.controller',
  'hr.recruiter',
  'hr.people-analyst',
  'product.product-manager',
  'product.ux-writer',
]

describe('ROLE_CATALOG', () => {
  it('has the 15 hireable roles of spec 6.2 plus board.director', () => {
    const hireable = ROLE_CATALOG.filter((r) => r.hireable).map((r) => r.id)
    expect([...hireable].sort()).toEqual([...SPEC_IDS].sort())
    const director = findCatalogRole('board.director')
    expect(director).toMatchObject({ sector: 'board', hireable: false })
    expect(ROLE_CATALOG).toHaveLength(16)
  })

  it('has unique ids that start with their sector', () => {
    const ids = ROLE_CATALOG.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const role of ROLE_CATALOG) {
      expect(role.id.startsWith(`${role.sector}.`)).toBe(true)
    }
  })

  it('has at least 2 roles in every hiring sector', () => {
    for (const sector of HIRING_SECTORS) {
      expect(
        ROLE_CATALOG.filter((r) => r.sector === sector).length,
      ).toBeGreaterThanOrEqual(2)
    }
  })

  it('fills every role with text, responsibilities and tools', () => {
    for (const role of ROLE_CATALOG) {
      expect(role.title.length).toBeGreaterThan(0)
      expect(role.summary.endsWith('.')).toBe(true)
      expect(role.responsibilities.length).toBeGreaterThanOrEqual(3)
      expect(role.tools.length).toBeGreaterThan(0)
      expect(role.starterSkills).toEqual([])
    }
  })

  it('lets only the spec roles lead a squad', () => {
    const leaders = ROLE_CATALOG.filter((r) => r.canLeadSquad).map((r) => r.id)
    expect([...leaders].sort()).toEqual(
      [
        'technology.software-architect',
        'marketing.campaign-strategist',
        'marketing.paid-media-analyst',
        'finance.controller',
        'hr.people-analyst',
        'product.product-manager',
      ].sort(),
    )
  })
})

describe('findCatalogRole', () => {
  it('finds a role by id', () => {
    expect(findCatalogRole('marketing.campaign-strategist')).toMatchObject({
      title: 'Estrategista de campanha',
      summary:
        'Planeja a campanha do briefing ao calendário e mede o que voltou.',
    })
  })

  it('returns undefined for an unknown id', () => {
    expect(findCatalogRole('nope')).toBeUndefined()
  })
})

describe('squadLeader', () => {
  const at = (day: number) => new Date(2026, 0, day)

  it('picks highest rank that can lead, earliest hire on tie', () => {
    const members = [
      { id: 'a', rank: 'elite' as const, canLeadSquad: false, hiredAt: at(1) },
      {
        id: 'b',
        rank: 'operator' as const,
        canLeadSquad: true,
        hiredAt: at(2),
      },
      {
        id: 'c',
        rank: 'specialist' as const,
        canLeadSquad: true,
        hiredAt: at(5),
      },
      {
        id: 'd',
        rank: 'specialist' as const,
        canLeadSquad: true,
        hiredAt: at(3),
      },
    ]
    expect(squadLeader(members)?.id).toBe('d')
    expect(squadLeader([...members].reverse())?.id).toBe('d')
  })

  it('keeps the first of two with the same rank and hire date', () => {
    const members = [
      {
        id: 'x',
        rank: 'operator' as const,
        canLeadSquad: true,
        hiredAt: at(1),
      },
      {
        id: 'y',
        rank: 'operator' as const,
        canLeadSquad: true,
        hiredAt: at(1),
      },
    ]
    expect(squadLeader(members)?.id).toBe('x')
  })

  it('returns undefined when nobody can lead', () => {
    expect(
      squadLeader([
        { rank: 'legend' as const, canLeadSquad: false, hiredAt: at(1) },
      ]),
    ).toBeUndefined()
    expect(squadLeader([])).toBeUndefined()
  })
})
