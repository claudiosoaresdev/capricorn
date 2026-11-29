import { describe, expect, it } from 'vitest'

import { agentIconFor } from '@capricorn/design-tokens'

import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import {
  seedPlan,
  seedPlanWorld,
  setTask,
  topTask,
} from '../../testing/plan-world.js'
import { seedTeamWorld } from '../../testing/team-world.js'
import { ListTeams } from './list-teams.use-case.js'

const at = (day: number) =>
  new Date(`2026-11-${String(day).padStart(2, '0')}T00:00:00Z`)

async function addRun(
  repos: InMemoryAgentRepositories,
  id: string,
  agentId: string,
  status: 'running' | 'completed',
) {
  await repos.runs.create({
    id,
    companyId: 'acme',
    projectId: 'p1',
    agentId,
    chatId: 'c1',
  })
  await repos.runs.update(id, { status })
}

describe('ListTeams', () => {
  it('GET /teams returns the automatic leader and the agents status', async () => {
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

    const { teams } = await new ListTeams(repos).execute({ companyId: 'acme' })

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
            leaderMode: 'auto',
            leaderSetByName: null,
            createdByName: null,
            createdAt: at(1),
            waitingTasks: 0,
            agents: [
              {
                id: 'a-qa',
                name: 'Kim',
                rank: 'elite',
                iconFace: 3,
                iconScheme: 'b',
                roleTitle: 'QA',
                canLeadSquad: false,
                hiredAt: at(3),
                status: 'new',
              },
              {
                id: 'a-arch',
                name: 'Iara',
                rank: 'recruit',
                iconFace: archIcon.face,
                iconScheme: archIcon.scheme,
                roleTitle: 'Arquiteto de software',
                canLeadSquad: true,
                hiredAt: at(4),
                status: 'new',
              },
              {
                id: 'a-lead',
                name: 'Rook',
                rank: 'recruit',
                iconFace: 5,
                iconScheme: 'a',
                roleTitle: 'Tech lead',
                canLeadSquad: true,
                hiredAt: at(5),
                status: 'new',
              },
            ],
          },
          {
            id: 'sq-qa',
            name: 'Testes',
            leader: null,
            leaderMode: 'auto',
            leaderSetByName: null,
            createdByName: null,
            createdAt: at(2),
            waitingTasks: 0,
            agents: [
              {
                id: 'a-sem-funcao',
                name: 'Vera',
                rank: 'recruit',
                iconFace: 2,
                iconScheme: 'a',
                roleTitle: null,
                canLeadSquad: false,
                hiredAt: at(6),
                status: 'new',
              },
              {
                id: 'a-legado',
                name: 'Nyx',
                rank: 'recruit',
                iconFace: 9,
                iconScheme: 'b',
                roleTitle: null,
                canLeadSquad: false,
                hiredAt: at(7),
                status: 'new',
              },
            ],
          },
        ],
      },
    ])
  })

  it('empresa sem equipes → lista vazia', async () => {
    const repos = createInMemoryAgentRepositories()

    expect(await new ListTeams(repos).execute({ companyId: 'acme' })).toEqual({
      capri: null,
      teams: [],
    })
  })

  it('GET teams returns capri, effective leader and agent status', async () => {
    const repos = createInMemoryAgentRepositories()
    repos.data.userNames.set('u-ana', 'Ana')
    seedTeamWorld(repos)
    repos.data.squads.get('launches')!.createdByUserId = 'u-ana'
    await repos.teams.setLeader({
      squadId: 'launches',
      mode: 'manual',
      leaderId: 'bia',
      setByUserId: 'u-ana',
    })
    await addRun(repos, 'r1', 'iara', 'running')
    await addRun(repos, 'r2', 'kim', 'completed')

    const { capri, teams } = await new ListTeams(repos).execute({
      companyId: 'acme',
    })

    expect(capri).toEqual({
      id: 'capri',
      name: 'Capri',
      rank: 'legend',
      iconFace: 9,
      iconScheme: 'a',
      roleTitle: 'Diretora',
      canLeadSquad: false,
      hiredAt: at(1),
      status: 'new',
    })
    const launches = teams[0]!.squads[0]!
    expect(launches).toMatchObject({
      id: 'launches',
      leader: { id: 'bia', name: 'Bia', rank: 'recruit' },
      leaderMode: 'manual',
      leaderSetByName: 'Ana',
      createdByName: 'Ana',
    })
    expect(launches.agents.map((a) => [a.id, a.status])).toEqual([
      ['iara', 'working'],
      ['kim', 'idle'],
      ['bia', 'new'],
    ])
  })

  it('a pinned leader whose role stopped leading falls back to the automatic one', async () => {
    const repos = createInMemoryAgentRepositories()
    seedTeamWorld(repos)
    await repos.teams.setLeader({
      squadId: 'launches',
      mode: 'manual',
      leaderId: 'kim',
      setByUserId: 'u-ana',
    })

    const { teams } = await new ListTeams(repos).execute({ companyId: 'acme' })

    expect(teams[0]!.squads[0]).toMatchObject({
      leader: { id: 'iara' },
      leaderMode: 'manual',
      leaderSetByName: 'u-ana',
    })
  })

  it('teams show waitingTasks', async () => {
    const repos = createInMemoryAgentRepositories()
    await seedPlanWorld(repos)
    const plan = await seedPlan(repos, {
      tasks: [
        { squadId: 'content' },
        { squadId: 'content' },
        { squadId: 'core' },
      ],
    })
    for (const n of [1, 2]) {
      setTask(repos, topTask(repos, plan.id, n).id, {
        status: 'waiting_leader',
      })
    }

    const { teams } = await new ListTeams(repos).execute({ companyId: 'acme' })

    expect(
      teams.flatMap((t) => t.squads.map((s) => [s.id, s.waitingTasks])),
    ).toEqual([
      ['launches', 0],
      ['content', 2],
      ['core', 0],
    ])
  })
})
