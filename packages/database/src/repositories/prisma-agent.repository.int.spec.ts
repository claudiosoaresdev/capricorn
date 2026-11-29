import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import {
  createPrismaAgentRepository,
  type HireAgentInput,
  NameTakenError,
  SquadNameTakenError,
} from './prisma-agent.repository.ts'

const prisma = createTestPrisma()
const { agents } = createPrismaAgentRepository(prisma)

const personality = {
  tone: 'warm',
  pace: 'concise',
  stance: 'cautious',
  reporting: 'bullets',
  blurb: '“Fala com calma.”',
} as const

const profile = {
  company: ['Vende café'],
  people: ['Ana prefere resumo'],
  work: [],
}

function aHire(overrides: Partial<HireAgentInput> = {}): HireAgentInput {
  return {
    id: 'agent-iara',
    companyId: 'company-acme',
    name: 'Iara',
    iconFace: 3,
    iconScheme: 'b',
    sector: 'marketing',
    roleId: 'marketing.campaign-strategist',
    personality,
    modelId: 'haiku-5.5',
    workModelId: 'haiku-5.5',
    hiredByUserId: 'user-ana',
    hiredAt: NOW,
    squad: { newName: 'Lançamentos' },
    ...overrides,
  }
}

const counts = async () => ({
  teams: await prisma.team.count(),
  squads: await prisma.squad.count(),
  agents: await prisma.agent.count(),
})

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-beta', name: 'Beta' })
  await prisma.agent.createMany({
    data: [
      { id: 'agent-ze', companyId: 'company-acme', name: 'Zé', nameKey: 'zé' },
      {
        id: 'agent-capri',
        companyId: 'company-acme',
        name: 'Capri',
        nameKey: 'capri',
        rank: 'LEGEND',
      },
      {
        id: 'agent-beto',
        companyId: 'company-beta',
        name: 'Beto',
        nameKey: 'beto',
      },
    ],
  })
})
afterAll(() => prisma.$disconnect())

describe('agents', () => {
  it('findById returns the agent with its company, or null', async () => {
    expect(await agents.findById('agent-ze')).toStrictEqual({
      id: 'agent-ze',
      companyId: 'company-acme',
      name: 'Zé',
    })
    expect(await agents.findById('nada')).toBeNull()
  })

  it('countByCompany counts only the agents of that company', async () => {
    expect(await agents.countByCompany('company-acme')).toBe(2)
    expect(await agents.countByCompany('company-beta')).toBe(1)
    expect(await agents.countByCompany('outra')).toBe(0)
  })

  it('listNameKeys returns the keys of the company only', async () => {
    expect((await agents.listNameKeys('company-acme')).sort()).toEqual([
      'capri',
      'zé',
    ])
    expect(await agents.listNameKeys('outra')).toEqual([])
  })
})

describe('agents.hire', () => {
  it('creates team and squad once', async () => {
    const first = await agents.hire(aHire())
    await agents.hire(
      aHire({ id: 'agent-kim', name: 'Kim', squad: { id: first.squadId } }),
    )
    await agents.hire(
      aHire({ id: 'agent-vera', name: 'Vera', squad: { newName: 'Growth' } }),
    )

    expect(first).toStrictEqual({
      id: 'agent-iara',
      name: 'Iara',
      squadId: expect.any(String),
    })
    expect(await counts()).toEqual({ teams: 1, squads: 2, agents: 6 })
    const iara = await prisma.agent.findUniqueOrThrow({
      where: { id: 'agent-iara' },
    })
    expect(iara).toMatchObject({
      name: 'Iara',
      nameKey: 'iara',
      rank: 'RECRUIT',
      iconFace: 3,
      iconScheme: 'b',
      sector: 'marketing',
      roleId: 'marketing.campaign-strategist',
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId: first.squadId,
      hiredByUserId: 'user-ana',
      hiredAt: NOW,
      memoryProfile: null,
    })
    // o squad novo guarda quem contratou como criador
    const created = await prisma.squad.findUniqueOrThrow({
      where: { id: first.squadId },
    })
    expect(created.createdByUserId).toBe('user-ana')
  })

  it('with duplicate nameKey throws NameTakenError and writes nothing', async () => {
    await expect(
      agents.hire(aHire({ id: 'agent-ze-2', name: '  ZÉ ' })),
    ).rejects.toBeInstanceOf(NameTakenError)

    expect(await counts()).toEqual({ teams: 0, squads: 0, agents: 3 })
  })

  it('with taken squad name throws SquadNameTakenError and writes nothing', async () => {
    await agents.hire(aHire())
    const before = await counts()

    await expect(
      agents.hire(
        aHire({
          id: 'agent-kim',
          name: 'Kim',
          squad: { newName: 'Lançamentos' },
        }),
      ),
    ).rejects.toBeInstanceOf(SquadNameTakenError)
    expect(await counts()).toEqual(before)

    // a equipe nova do setor também volta atrás
    await expect(
      agents.hire(
        aHire({
          id: 'agent-kim',
          name: 'Kim',
          sector: 'technology',
          squad: { newName: 'Lançamentos' },
        }),
      ),
    ).rejects.toBeInstanceOf(SquadNameTakenError)
    expect(await counts()).toEqual(before)
  })

  it('rethrows other errors untouched', async () => {
    await expect(
      agents.hire(aHire({ companyId: 'nao-existe' })),
    ).rejects.not.toBeInstanceOf(NameTakenError)
    await expect(
      agents.hire(aHire({ squad: { id: 'squad-nao-existe' } })),
    ).rejects.toThrow()
    expect(await counts()).toEqual({ teams: 0, squads: 0, agents: 3 })
  })
})

describe('agents.findDetail / update / updateMemoryProfile', () => {
  it('findDetail returns every field plus squad name and team sector', async () => {
    const { squadId } = await agents.hire(aHire())

    expect(await agents.findDetail('agent-iara')).toStrictEqual({
      id: 'agent-iara',
      companyId: 'company-acme',
      name: 'Iara',
      nameKey: 'iara',
      rank: 'recruit',
      rankLocked: false,
      iconFace: 3,
      iconScheme: 'b',
      sector: 'marketing',
      roleId: 'marketing.campaign-strategist',
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId,
      squadName: 'Lançamentos',
      teamSector: 'marketing',
      hiredAt: NOW,
      hiredByUserId: 'user-ana',
      memoryProfile: null,
      memoryProfileUpdatedAt: null,
    })
    expect(await agents.findDetail('nada')).toBeNull()
  })

  it('findDetail of an agent without squad nor hire data has nulls', async () => {
    expect(await agents.findDetail('agent-capri')).toMatchObject({
      rank: 'legend',
      iconFace: null,
      iconScheme: null,
      personality: null,
      squadId: null,
      squadName: null,
      teamSector: null,
      memoryProfile: null,
    })
  })

  it('findDetail ignores malformed personality and profile json', async () => {
    await prisma.agent.update({
      where: { id: 'agent-ze' },
      data: { personality: { tone: 'x' }, memoryProfile: { company: 1 } },
    })

    expect(await agents.findDetail('agent-ze')).toMatchObject({
      personality: null,
      memoryProfile: null,
    })
  })

  it('update renames (with nameKey), changes personality and models', async () => {
    await agents.update('agent-ze', {
      name: ' Zé  Bento ',
      personality: { ...personality, tone: 'direct' },
      modelId: 'sonnet-5.5',
      workModelId: 'opus-5.5',
    })

    expect(await agents.findDetail('agent-ze')).toMatchObject({
      name: 'Zé  Bento',
      nameKey: 'zé bento',
      personality: { ...personality, tone: 'direct' },
      modelId: 'sonnet-5.5',
      workModelId: 'opus-5.5',
    })
    await agents.update('agent-ze', { modelId: 'haiku-5.5' })
    expect(await agents.findDetail('agent-ze')).toMatchObject({
      name: 'Zé  Bento',
      modelId: 'haiku-5.5',
    })
  })

  it('update to a name already taken (case-insensitive) throws NameTakenError', async () => {
    await expect(
      agents.update('agent-ze', { name: 'CAPRI' }),
    ).rejects.toBeInstanceOf(NameTakenError)
    await expect(
      agents.update('nao-existe', { name: 'Novo' }),
    ).rejects.not.toBeInstanceOf(NameTakenError)
    expect((await agents.findDetail('agent-ze'))?.name).toBe('Zé')
  })

  it('updateMemoryProfile stores the whole profile and when', async () => {
    const at = new Date('2026-11-27T10:00:00.000Z')
    await agents.updateMemoryProfile('agent-ze', profile, at)

    expect(await agents.findDetail('agent-ze')).toMatchObject({
      memoryProfile: profile,
      memoryProfileUpdatedAt: at,
    })
  })
})
