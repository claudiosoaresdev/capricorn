import { describe, expect, it } from 'vitest'

import { agentIconFor } from '@capricorn/design-tokens'

import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ListTeams } from './list-teams.use-case.js'

const at = (day: number) =>
  new Date(`2026-11-${String(day).padStart(2, '0')}T00:00:00Z`)

describe('ListTeams', () => {
  it('GET /teams returns leader by squadLeader', async () => {
    const repos = createInMemoryAgentRepositories()
    seedSquad(repos, {
      id: 'sq-core',
      name: 'Core',
      sector: 'technology',
      createdAt: at(1),
    })
    seedSquad(repos, {
      id: 'sq-qa',
      name: 'Testes',
      sector: 'technology',
      createdAt: at(2),
    })
    seedSquad(repos, {
      id: 'sq-beta',
      name: 'Beta',
      sector: 'technology',
      companyId: 'beta',
    })
    await repos.agentRoles.create({
      id: 'r-lead',
      companyId: 'acme',
      sector: 'technology',
      title: 'Tech lead',
      summary: 'Lidera.',
      responsibilities: ['Lidera'],
      tools: [],
      starterSkills: [],
      canLeadSquad: true,
      createdByUserId: 'u1',
      createdAt: at(1),
    })
    // QA (não lidera) com rank maior; arquiteto recruta lidera; tech lead da empresa empata e
    // perde por ter sido contratado depois.
    seedAgent(repos, {
      id: 'a-qa',
      name: 'Kim',
      rank: 'elite',
      roleId: 'technology.qa',
      squadId: 'sq-core',
      iconFace: 3,
      iconScheme: 'b',
      hiredAt: at(3),
    })
    seedAgent(repos, {
      id: 'a-arch',
      name: 'Iara',
      roleId: 'technology.software-architect',
      squadId: 'sq-core',
      hiredAt: at(4),
    })
    seedAgent(repos, {
      id: 'a-lead',
      name: 'Rook',
      roleId: 'r-lead',
      squadId: 'sq-core',
      iconFace: 5,
      iconScheme: 'a',
      hiredAt: at(5),
    })
    seedAgent(repos, {
      id: 'a-sem-funcao',
      name: 'Vera',
      roleId: 'apagada',
      squadId: 'sq-qa',
      iconFace: 2,
      iconScheme: 'a',
      hiredAt: at(6),
    })
    // agente sem função gravada (antes da contratação existir)
    seedAgent(repos, {
      id: 'a-legado',
      name: 'Nyx',
      squadId: 'sq-qa',
      iconFace: 9,
      iconScheme: 'b',
      hiredAt: at(7),
    })

    const teams = await new ListTeams(repos).execute({ companyId: 'acme' })

    const archIcon = agentIconFor('a-arch')
    expect(teams).toEqual([
      {
        id: 'team-technology-acme',
        sector: 'technology',
        label: 'Tecnologia',
        squads: [
          {
            id: 'sq-core',
            name: 'Core',
            leader: { id: 'a-arch', name: 'Iara', rank: 'recruit' },
            agents: [
              {
                id: 'a-qa',
                name: 'Kim',
                rank: 'elite',
                iconFace: 3,
                iconScheme: 'b',
                roleTitle: 'QA',
              },
              {
                id: 'a-arch',
                name: 'Iara',
                rank: 'recruit',
                iconFace: archIcon.face,
                iconScheme: archIcon.scheme,
                roleTitle: 'Arquiteto de software',
              },
              {
                id: 'a-lead',
                name: 'Rook',
                rank: 'recruit',
                iconFace: 5,
                iconScheme: 'a',
                roleTitle: 'Tech lead',
              },
            ],
          },
          {
            id: 'sq-qa',
            name: 'Testes',
            leader: null,
            agents: [
              {
                id: 'a-sem-funcao',
                name: 'Vera',
                rank: 'recruit',
                iconFace: 2,
                iconScheme: 'a',
                roleTitle: null,
              },
              {
                id: 'a-legado',
                name: 'Nyx',
                rank: 'recruit',
                iconFace: 9,
                iconScheme: 'b',
                roleTitle: null,
              },
            ],
          },
        ],
      },
    ])
  })

  it('empresa sem equipes → lista vazia', async () => {
    const repos = createInMemoryAgentRepositories()

    expect(await new ListTeams(repos).execute({ companyId: 'acme' })).toEqual(
      [],
    )
  })
})
