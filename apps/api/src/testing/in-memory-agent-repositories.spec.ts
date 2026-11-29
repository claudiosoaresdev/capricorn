import { beforeEach, describe, expect, it } from 'vitest'

import { SquadNameTakenError, TeamExistsError } from '@capricorn/database'

import { createInMemoryAgentRepositories } from './in-memory-agent-repositories.js'

let repos: ReturnType<typeof createInMemoryAgentRepositories>

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  repos.data.rankRestrictions.set('p1', [
    {
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    },
  ])
})

describe('projects.setRankCell (em memória)', () => {
  it('move a ação entre as listas e devolve o nível anterior', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'p1',
      rank: 'OPERATOR',
      action: 'PUSH',
      level: 'allow',
    })

    expect(result).toEqual({ previous: 'deny' })
    expect(await repos.projects.findRankPolicies('p1')).toEqual([
      {
        rank: 'OPERATOR',
        allowedActions: ['READ', 'EDIT', 'PUSH'],
        deniedActions: [],
        approvalActions: ['RUN_COMMAND'],
      },
    ])
  })

  it('cria a linha do rank quando não há, com previous null', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'p1',
      rank: 'ELITE',
      action: 'EDIT',
      level: 'ask',
    })

    expect(result).toEqual({ previous: null })
    expect(await repos.projects.findRankPolicies('p1')).toContainEqual({
      rank: 'ELITE',
      allowedActions: [],
      deniedActions: [],
      approvalActions: ['EDIT'],
    })
  })

  it('cria a linha também em projeto sem nenhuma restrição', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'novo',
      rank: 'RECRUIT',
      action: 'READ',
      level: 'allow',
    })

    expect(result).toEqual({ previous: null })
    expect(await repos.projects.findRankPolicies('novo')).toHaveLength(1)
  })
})

describe('teams (em memória)', () => {
  const hireAt = (
    id: string,
    squad: { id: string } | { newName: string },
    minute: number,
  ) =>
    repos.agents.hire({
      id,
      companyId: 'c1',
      name: id,
      iconFace: 1,
      iconScheme: 'a',
      sector: 'marketing',
      roleId: 'marketing.x',
      personality: {
        tone: 'direct',
        pace: 'concise',
        stance: 'bold',
        reporting: 'narrative',
        blurb: 'x',
      },
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      hiredByUserId: 'u1',
      hiredAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
      squad,
    })
  const pin = (squadId: string, leaderId: string) =>
    repos.teams.setLeader({
      squadId,
      mode: 'manual',
      leaderId,
      setByUserId: 'u1',
    })
  const seed = async () => {
    const { squadId: launches } = await hireAt('iara', { newName: 'A' }, 0)
    await hireAt('kim', { id: launches }, 1)
    const { squadId: content } = await hireAt('vera', { newName: 'B' }, 2)
    return {
      launches,
      content,
      teamId: repos.data.squads.get(launches)!.teamId,
    }
  }

  it('findCapri acha a Capri da empresa fora de qualquer squad', async () => {
    repos.data.agents.set('capri', {
      id: 'capri',
      companyId: 'c1',
      name: 'Capri',
      roleId: 'board.director',
    })

    expect(await repos.teams.findCapri('c1')).toMatchObject({
      id: 'capri',
      roleId: 'board.director',
      hasRuns: false,
    })
    expect(await repos.teams.findCapri('c2')).toBeNull()
  })

  it('createTeam recusa a segunda equipe do setor', async () => {
    const created = await repos.teams.createTeam({
      companyId: 'c1',
      sector: 'finance',
    })

    expect(repos.data.teams.get(created.id)).toMatchObject({
      sector: 'finance',
    })
    await expect(
      repos.teams.createTeam({ companyId: 'c1', sector: 'finance' }),
    ).rejects.toBeInstanceOf(TeamExistsError)
  })

  it('createSquad move os membros, zera o líder fixo de origem e grava o limite', async () => {
    const { launches, teamId } = await seed()
    await pin(launches, 'kim')

    const created = await repos.teams.createSquad({
      companyId: 'c1',
      teamId,
      name: 'Novo',
      memberIds: ['kim'],
      createdByUserId: 'u1',
      monthlyLimitUsd: 9,
    })

    expect(repos.data.agents.get('kim')!.squadId).toBe(created.id)
    expect(repos.data.squads.get(launches)).toMatchObject({
      leaderMode: 'auto',
      leaderId: null,
      leaderSetByUserId: null,
    })
    expect(await repos.spending.listLimits('c1')).toEqual([
      { squadId: created.id, amountUsd: 9 },
    ])
  })

  it('createSquad mantém o líder fixo quando outro membro sai e não cria limite sem valor', async () => {
    const { launches, teamId } = await seed()
    await pin(launches, 'iara')

    await repos.teams.createSquad({
      companyId: 'c1',
      teamId,
      name: 'Novo',
      memberIds: ['kim'],
      createdByUserId: 'u1',
      monthlyLimitUsd: null,
    })

    expect(repos.data.squads.get(launches)).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'iara',
    })
    expect(repos.data.limits).toEqual([])
  })

  it('createSquad ignora membro que não existe, como o Prisma', async () => {
    const { teamId } = await seed()

    const created = await repos.teams.createSquad({
      companyId: 'c1',
      teamId,
      name: 'Novo',
      memberIds: ['fantasma'],
      createdByUserId: 'u1',
      monthlyLimitUsd: null,
    })

    expect(repos.data.squads.has(created.id)).toBe(true)
  })

  it('createSquad com nome em uso não move ninguém', async () => {
    const { launches, teamId } = await seed()

    await expect(
      repos.teams.createSquad({
        companyId: 'c1',
        teamId,
        name: 'B',
        memberIds: ['kim'],
        createdByUserId: 'u1',
        monthlyLimitUsd: null,
      }),
    ).rejects.toBeInstanceOf(SquadNameTakenError)

    expect(repos.data.agents.get('kim')!.squadId).toBe(launches)
    expect(repos.data.squads.size).toBe(2)
  })

  it('findSquad, setLeader e moveAgent', async () => {
    const { launches, content } = await seed()
    expect(await repos.teams.findSquad('nada')).toBeNull()
    expect(await repos.teams.findSquad(launches)).toEqual({
      id: launches,
      companyId: 'c1',
      teamId: expect.any(String),
      name: 'A',
      leaderMode: 'auto',
      leaderId: null,
    })

    await pin(launches, 'kim')
    expect(await repos.teams.findSquad(launches)).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'kim',
    })
    await repos.teams.setLeader({
      squadId: launches,
      mode: 'auto',
      leaderId: 'kim',
      setByUserId: 'u1',
    })
    expect(await repos.teams.findSquad(launches)).toMatchObject({
      leaderMode: 'auto',
      leaderId: null,
    })
    await expect(pin('nada', 'kim')).rejects.toThrow('squad nada não existe')

    await pin(launches, 'kim')
    expect(
      await repos.teams.moveAgent({ agentId: 'kim', squadId: content }),
    ).toEqual({ fromSquadId: launches })
    expect(await repos.teams.findSquad(launches)).toMatchObject({
      leaderMode: 'auto',
      leaderId: null,
    })

    // kim está em `content`: volta para `launches`, é fixado e "muda" para o mesmo squad
    expect(
      await repos.teams.moveAgent({ agentId: 'kim', squadId: launches }),
    ).toEqual({ fromSquadId: content })
    await pin(launches, 'kim')
    expect(
      await repos.teams.moveAgent({ agentId: 'kim', squadId: launches }),
    ).toEqual({ fromSquadId: launches })
    expect(await repos.teams.findSquad(launches)).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'kim',
    })

    repos.data.agents.get('kim')!.squadId = null
    expect(
      await repos.teams.moveAgent({ agentId: 'kim', squadId: launches }),
    ).toEqual({ fromSquadId: null })
    await expect(
      repos.teams.moveAgent({ agentId: 'nada', squadId: launches }),
    ).rejects.toThrow('agente nada não existe')
  })

  it('moveAgent do líder fixo para outro squad limpa o líder do squad de origem', async () => {
    const { launches, content } = await seed()
    await pin(launches, 'kim')

    await repos.teams.moveAgent({ agentId: 'kim', squadId: content })

    expect(await repos.teams.findSquad(launches)).toMatchObject({
      leaderMode: 'auto',
      leaderId: null,
    })
    expect(repos.data.squads.get(launches)!.leaderSetByUserId).toBeNull()
  })

  it('listTree traz o líder fixo, quem fixou e criou, e as execuções do agente', async () => {
    const { launches } = await seed()
    await pin(launches, 'kim')
    repos.data.squads.get(launches)!.createdByUserId = 'u1'
    repos.data.userNames.set('u1', 'Ana')
    const run = (id: string, status: 'queued' | 'running' | 'completed') =>
      repos.data.runs.set(id, { id, agentId: 'iara', status } as never)
    run('r1', 'queued')
    run('r2', 'running')
    run('r3', 'completed')

    const [team] = await repos.teams.listTree('c1')
    const squad = team!.squads.find((s) => s.id === launches)!

    expect(squad).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'kim',
      leaderSetBy: { userId: 'u1', name: 'Ana' },
      createdBy: { userId: 'u1', name: 'Ana' },
    })
    expect(squad.agents.find((a) => a.id === 'iara')).toMatchObject({
      activeRuns: 2,
      hasRuns: true,
    })
    expect(squad.agents.find((a) => a.id === 'kim')).toMatchObject({
      activeRuns: 0,
      hasRuns: false,
    })
    const other = team!.squads.find((s) => s.id !== launches)!
    // o squad criado na contratação guarda quem contratou
    expect(other).toMatchObject({
      leaderSetBy: null,
      createdBy: { userId: 'u1', name: 'Ana' },
    })
  })

  it('listTree usa o id quando o nome da pessoa não é conhecido', async () => {
    const { launches } = await seed()
    repos.data.squads.get(launches)!.createdByUserId = 'u9'

    const [team] = await repos.teams.listTree('c1')

    expect(team!.squads[0]!.createdBy).toEqual({ userId: 'u9', name: 'u9' })
  })
})
