import { beforeEach, describe, expect, it } from 'vitest'

import {
  PlanSlugTakenError,
  SquadNameTakenError,
  TeamExistsError,
} from '@capricorn/database'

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

describe('runs.listActiveByAgent (em memória)', () => {
  it('lista as execuções na fila ou rodando do agente, da mais antiga para a mais nova', async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 10, 29, 12, minute))
    const run = (id: string, status: string, minute: number, agentId = 'a1') =>
      repos.data.runs.set(id, {
        id,
        agentId,
        status,
        createdAt: at(minute),
      } as never)
    run('r1', 'running', 2)
    run('r2', 'queued', 1)
    run('r3', 'completed', 0)
    run('r4', 'queued', 0, 'a2')

    expect((await repos.runs.listActiveByAgent('a1')).map((r) => r.id)).toEqual(
      ['r2', 'r1'],
    )
  })

  it('create grava a execução de tarefa sem chat', async () => {
    const run = await repos.runs.create({
      companyId: 'c1',
      projectId: 'p1',
      agentId: 'a1',
      chatId: null,
      taskId: 't1',
      threadId: 'th1',
      taskRole: 'review',
    })

    expect(run).toMatchObject({
      chatId: null,
      taskId: 't1',
      threadId: 'th1',
      taskRole: 'review',
      resultText: null,
    })
    expect(
      await repos.runs.create({
        companyId: 'c1',
        projectId: 'p1',
        agentId: 'a1',
        chatId: 'chat-1',
      }),
    ).toMatchObject({ taskId: null, threadId: null, taskRole: null })
  })
})

describe('plans (em memória)', () => {
  const NOW = new Date('2026-11-29T12:00:00Z')
  const at = (minute: number) => new Date(NOW.getTime() + minute * 60_000)
  const draft = (
    overrides: Partial<Parameters<typeof repos.plans.createDraft>[0]> = {},
  ) =>
    repos.plans.createDraft({
      companyId: 'c1',
      projectId: 'p1',
      chatId: 'chat-1',
      proposedByRunId: 'run-p1',
      slug: 'login',
      title: 'Login',
      summary: 'Resumo',
      estimateUsd: 1,
      estimateMinutes: 30,
      createdByUserId: 'u1',
      tasks: [
        { n: 1, kind: 'work', title: 'T1', acceptance: 'A1', squadId: 's1' },
        {
          id: 'task-verify',
          n: 2,
          kind: 'verify',
          title: 'T2',
          acceptance: 'A2',
          dependsOn: [1],
          createdAt: NOW,
        },
      ],
      ...overrides,
    })

  it('createDraft cria o rascunho com as tarefas e troca o anterior do mesmo chat', async () => {
    const first = await draft()
    const other = await draft({ chatId: 'chat-2', slug: 'outro' })

    const second = await draft({
      id: 'plan-2',
      slug: 'login-2',
      createdAt: NOW,
    })

    expect(second).toMatchObject({
      id: 'plan-2',
      status: 'awaiting_start',
      startedAt: null,
      createdAt: NOW,
    })
    expect((await repos.plans.findById(first.id))?.status).toBe('replaced')
    expect((await repos.plans.findById(other.id))?.status).toBe(
      'awaiting_start',
    )
    expect(await repos.plans.findById('nada')).toBeNull()
    const [listed] = await repos.plans.listByProject('p1')
    expect(listed!.id).toBe('plan-2')
    expect(listed!.tasks.map((t) => [t.n, t.kind, t.dependsOn])).toEqual([
      [1, 'work', []],
      [2, 'verify', [1]],
    ])
    expect(listed!.tasks[0]).toMatchObject({
      status: 'pending',
      squadId: 's1',
      detail: '',
      currentRun: null,
    })
    expect(listed!.tasks[1]!.id).toBe('task-verify')
  })

  it('slug repetido no projeto → PlanSlugTakenError, sem trocar o rascunho', async () => {
    const first = await draft()

    await expect(draft()).rejects.toBeInstanceOf(PlanSlugTakenError)

    expect((await repos.plans.findById(first.id))?.status).toBe(
      'awaiting_start',
    )
    expect(await repos.plans.listSlugs('p1')).toEqual(['login'])
    expect(await repos.plans.listSlugs('p9')).toEqual([])
  })

  it('listActive e transitionPlan', async () => {
    const plan = await draft()
    expect(await repos.plans.listActive()).toEqual([])

    const start = () =>
      repos.plans.transitionPlan(plan.id, ['awaiting_start'], {
        status: 'running',
        startedByUserId: 'u1',
      })
    expect(await start()).toBe(true)
    expect(await start()).toBe(false)
    expect(await repos.plans.transitionPlan('nada', ['running'], {})).toBe(
      false,
    )

    expect((await repos.plans.listActive()).map((p) => p.id)).toEqual([plan.id])
  })

  it('updateTask com guarda de status perde para a mudança concorrente', async () => {
    await draft()
    const task = (await repos.plans.listByProject('p1'))[0]!.tasks[0]!
    await repos.runs.create({
      id: 'run-t1',
      companyId: 'c1',
      projectId: 'p1',
      agentId: 'a1',
      chatId: null,
      taskId: task.id,
      taskRole: 'work',
    })

    expect(
      await repos.plans.updateTask(task.id, {
        status: 'working',
        currentRunId: 'run-t1',
      }),
    ).toBe(true)
    const results = await Promise.all([
      repos.plans.updateTask(
        task.id,
        { status: 'done' },
        { status: ['working'] },
      ),
      repos.plans.updateTask(
        task.id,
        { status: 'done' },
        { status: ['working'] },
      ),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await repos.plans.updateTask('nada', { status: 'done' })).toBe(false)

    const listed = (await repos.plans.listByProject('p1'))[0]!.tasks[0]!
    expect(listed).toMatchObject({ status: 'done' })
    expect(listed.currentRun).toMatchObject({ id: 'run-t1' })
    expect((await repos.plans.findTaskByRun('run-t1'))?.id).toBe(task.id)
    expect(await repos.plans.findTaskByRun('nada')).toBeNull()
  })

  it('lista as do topo por n e depois as subtarefas pelo n da mãe e pelo n delas', async () => {
    await draft()
    const [first, second] = (await repos.plans.listByProject('p1'))[0]!.tasks
    await repos.plans.createSubtasks(second!.id, [
      { title: '2.1', detail: '', assigneeId: 'a1', createdAt: NOW },
    ])
    await repos.plans.createSubtasks(first!.id, [
      { title: '1.1', detail: '', assigneeId: 'a1', createdAt: at(5) },
      { title: '1.2', detail: '', assigneeId: 'a1', createdAt: at(-5) },
    ])

    const listed = (await repos.plans.listByProject('p1'))[0]!.tasks

    expect(listed.map((t) => t.title)).toEqual([
      'T1',
      'T2',
      '1.1',
      '1.2',
      '2.1',
    ])
  })

  it('updateTask: guarda pela execução atual e campos undefined não mudam', async () => {
    await draft()
    const task = (await repos.plans.listByProject('p1'))[0]!.tasks[0]!

    expect(
      await repos.plans.updateTask(
        task.id,
        { status: 'working', currentRunId: 'run-1' },
        { status: ['pending'], currentRunId: null },
      ),
    ).toBe(true)
    expect(
      await repos.plans.updateTask(
        task.id,
        { status: 'reviewing' },
        { currentRunId: 'run-velho' },
      ),
    ).toBe(false)
    expect(
      await repos.plans.updateTask(task.id, {
        squadId: undefined,
        attempts: 1,
      }),
    ).toBe(true)

    expect(repos.data.tasks.get(task.id)).toMatchObject({
      status: 'working',
      currentRunId: 'run-1',
      squadId: 's1',
      attempts: 1,
    })
  })

  it('createSubtasks numera as filhas 1..k e continua na rodada seguinte', async () => {
    await draft()
    const parent = (await repos.plans.listByProject('p1'))[0]!.tasks[0]!
    await repos.plans.updateTask(parent.id, { reworks: 1, assigneeId: 'x' })

    const created = await repos.plans.createSubtasks(parent.id, [
      { title: 'a', detail: 'd', assigneeId: 'a2' },
      { id: 'sub-b', title: 'b', detail: '', assigneeId: 'a1' },
    ])
    const more = await repos.plans.createSubtasks(parent.id, [
      { title: 'c', detail: '', assigneeId: 'a1' },
    ])

    expect(created.map((t) => [t.n, t.kind, t.round, t.squadId])).toEqual([
      [1, 'subtask', 1, 's1'],
      [2, 'subtask', 1, 's1'],
    ])
    expect(created[1]!.id).toBe('sub-b')
    expect(more.map((t) => t.n)).toEqual([3])
    // subtarefa sem responsável (o agente saiu) não entra
    await repos.plans.updateTask(more[0]!.id, { assigneeId: null })
    expect(await repos.plans.listAssigneeIds(parent.planId)).toEqual([
      'a1',
      'a2',
    ])
    await expect(
      repos.plans.createSubtasks('nada', [
        { title: 'x', detail: '', assigneeId: 'a1' },
      ]),
    ).rejects.toThrow()
  })

  it('costByPlan soma as execuções das tarefas; listBlockingApprovals traz a tarefa de cima', async () => {
    await draft()
    const plan = (await repos.plans.listByProject('p1'))[0]!
    const parent = plan.tasks[0]!
    const [sub] = await repos.plans.createSubtasks(parent.id, [
      { title: 'a', detail: '', assigneeId: 'a1' },
    ])
    for (const [id, taskId, cost] of [
      ['r1', parent.id, 0.25],
      ['r2', sub!.id, 0.5],
      ['r3', null, 9],
    ] as const) {
      await repos.runs.create({
        id,
        companyId: 'c1',
        projectId: 'p1',
        agentId: 'a1',
        chatId: null,
        taskId,
      })
      await repos.runs.update(id, { costUsd: cost })
    }
    expect(await repos.plans.costByPlan([plan.id, 'nada'])).toEqual(
      new Map([
        [plan.id, 0.75],
        ['nada', 0],
      ]),
    )

    await repos.plans.updateTask(sub!.id, {
      status: 'paused_no_approval',
      pausedApprovalId: 'ap-1',
    })
    await repos.plans.updateTask('task-verify', {
      status: 'paused_no_approval',
      pausedApprovalId: 'ap-2',
    })
    await repos.plans.updateTask(parent.id, { status: 'paused_no_approval' })
    expect(await repos.plans.listBlockingApprovals('c1')).toEqual([
      // pela criação da tarefa (o Verificar foi criado em NOW, depois das outras)
      {
        approvalId: 'ap-1',
        planId: plan.id,
        projectId: 'p1',
        task: { id: parent.id, n: 1, title: 'T1' },
      },
      {
        approvalId: 'ap-2',
        planId: plan.id,
        projectId: 'p1',
        task: { id: 'task-verify', n: 2, title: 'T2' },
      },
    ])
    expect(await repos.plans.listBlockingApprovals('outra')).toEqual([])

    await repos.plans.updateTask(parent.id, { status: 'waiting_leader' })
    await repos.plans.updateTask('task-verify', { status: 'waiting_leader' })
    expect(await repos.plans.countWaitingLeader('c1')).toEqual(
      new Map([['s1', 1]]),
    )
    expect(await repos.plans.countWaitingLeader('outra')).toEqual(new Map())

    await repos.plans.updateTask(sub!.id, { status: 'done' })
    expect(await repos.plans.cancelOpenTasks(plan.id)).toBe(2)
    expect(await repos.plans.cancelOpenTasks(plan.id)).toBe(0)
  })
})

describe('feed (em memória)', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 10, 29, 12, minute))

  it('a Geral e a thread da tarefa nascem uma vez só', async () => {
    const general = await repos.feed.findOrCreateGeneral('c1', 'p1')
    const again = await repos.feed.findOrCreateGeneral('c1', 'p1')
    const task = await repos.feed.createTaskThread('c1', 'p1', 't1')
    const taskAgain = await repos.feed.createTaskThread('c1', 'p1', 't1')

    expect(again.id).toBe(general.id)
    expect(general).toMatchObject({ generalOf: 'p1', taskId: null })
    expect(taskAgain.id).toBe(task.id)
    expect(task).toMatchObject({ taskId: 't1', generalOf: null })
    expect(await repos.feed.findThread(task.id)).toEqual(task)
    expect(await repos.feed.findThread('nada')).toBeNull()
  })

  it('posts: eventId repetido → null; listThreads e listPosts', async () => {
    const general = await repos.feed.findOrCreateGeneral('c1', 'p1')
    const task = await repos.feed.createTaskThread('c1', 'p1', 't1')
    repos.data.feedThreads.get(task.id)!.createdAt = at(30)
    await repos.feed.findOrCreateGeneral('c1', 'p2')

    const first = await repos.feed.createPost({
      threadId: general.id,
      type: 'message',
      authorKind: 'person',
      authorUserId: 'u1',
      text: 'p1',
      eventId: 'ev-1',
      createdAt: at(1),
    })
    expect(first).toMatchObject({
      authorAgentId: null,
      authorUserId: 'u1',
      targetSquadId: null,
      approvalId: null,
      runId: null,
      eventId: 'ev-1',
    })
    expect(
      await repos.feed.createPost({
        threadId: general.id,
        type: 'message',
        authorKind: 'person',
        text: 'de novo',
        eventId: 'ev-1',
      }),
    ).toBeNull()
    for (const minute of [2, 3]) {
      await repos.feed.createPost({
        threadId: general.id,
        type: 'report',
        authorKind: 'agent',
        authorAgentId: 'a1',
        text: `p${minute}`,
        createdAt: at(minute),
      })
    }
    await repos.feed.createPost({
      threadId: general.id,
      type: 'system',
      authorKind: 'system',
      text: 'sem data',
    })

    const threads = await repos.feed.listThreads('p1')
    expect(threads.map((t) => [t.id, t.postCount])).toEqual([
      [task.id, 0],
      [general.id, 4],
    ])
    expect(threads[1]!.lastPost?.text).toBe('p3')

    expect(
      (await repos.feed.listPosts(general.id, { limit: 2 })).map((p) => p.text),
    ).toEqual(['p2', 'p3'])
    expect(
      (await repos.feed.listPosts(general.id, { after: at(1), limit: 5 })).map(
        (p) => p.text,
      ),
    ).toEqual(['p2', 'p3'])
  })

  it('menções pendentes e entregues', async () => {
    await repos.feed.createMentions([
      {
        postId: 'post-1',
        threadId: 'th1',
        projectId: 'p1',
        agentId: 'a1',
        createdAt: at(2),
      },
      {
        id: 'm-old',
        postId: 'post-1',
        threadId: 'th1',
        projectId: 'p1',
        agentId: 'a2',
      },
    ])

    const pending = await repos.feed.listPendingMentions()
    expect(pending.map((m) => m.agentId)).toEqual(['a2', 'a1'])
    expect(pending[0]).toMatchObject({ id: 'm-old', deliveredRunId: null })

    expect(await repos.feed.markMentionsDelivered(['m-old'], 'run-1')).toBe(1)
    expect(await repos.feed.markMentionsDelivered(['m-old'], 'run-2')).toBe(0)
    // post reenviado: a mesma (post, agente) não se repete
    await repos.feed.createMentions([
      { postId: 'post-1', threadId: 'th1', projectId: 'p1', agentId: 'a1' },
    ])
    expect(
      (await repos.feed.listPendingMentions()).map((m) => m.agentId),
    ).toEqual(['a1'])
  })

  it('listUnpostedReplies: respostas que terminaram e ainda não foram dadas, marcando o pedido de ajuda', async () => {
    const reply = (
      id: string,
      fields: Partial<{
        status: 'completed' | 'failed' | 'cancelled' | 'running'
        resultText: string | null
        taskRole: 'reply' | 'work'
        threadId: string | null
        createdAt: Date
      }> = {},
    ) =>
      repos.data.runs.set(id, {
        id,
        companyId: 'c1',
        projectId: 'p1',
        agentId: 'a1',
        chatId: null,
        taskId: null,
        threadId: 'th1',
        taskRole: 'reply',
        squadId: null,
        status: 'completed',
        error: null,
        sessionId: null,
        resultText: 'Feito.',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        createdAt: at(1),
        finishedAt: null,
        ...fields,
      })
    const post = (
      fields: Partial<Parameters<typeof repos.feed.createPost>[0]>,
    ) =>
      repos.feed.createPost({
        threadId: 'th1',
        type: 'message',
        authorKind: 'agent',
        text: 'post',
        ...fields,
      })
    reply('r-new', { createdAt: at(5) })
    reply('r-help')
    reply('r-approval', { createdAt: at(6) })
    reply('r-failed', { status: 'failed', createdAt: at(7) })
    reply('r-cancelled', { status: 'cancelled', createdAt: at(8) })
    reply('r-system', { createdAt: at(9) })
    reply('r-posted')
    reply('r-warned', { status: 'failed' })
    reply('r-said')
    reply('r-decided')
    reply('r-running', { status: 'running' })
    reply('r-work', { taskRole: 'work' })
    reply('r-orphan', { threadId: null })
    await post({ type: 'approval', runId: 'r-approval' })
    // um post de sistema com o runId não é a resposta
    await post({ type: 'system', authorKind: 'system', runId: 'r-system' })
    await post({ runId: 'r-posted', eventId: 'reply:r-posted' })
    await post({
      type: 'system',
      authorKind: 'system',
      eventId: 'reply-failed:r-warned',
    })
    await post({ runId: 'r-said' })
    await post({ type: 'decision', runId: 'r-decided' })
    const help = await post({ type: 'help_request', text: 'ajuda' })
    await repos.feed.createMentions([
      {
        id: 'm-help',
        postId: help!.id,
        threadId: 'th1',
        projectId: 'p1',
        agentId: 'a1',
      },
      // a menção de um post que sumiu não conta como pedido de ajuda
      {
        id: 'm-gone',
        postId: 'sumiu',
        threadId: 'th1',
        projectId: 'p1',
        agentId: 'a1',
      },
    ])
    await repos.feed.markMentionsDelivered(['m-help'], 'r-help')
    await repos.feed.markMentionsDelivered(['m-gone'], 'r-new')

    const replies = await repos.feed.listUnpostedReplies()

    expect(
      replies.map(({ run, answersHelpRequest }) => [
        run.id,
        answersHelpRequest,
      ]),
    ).toEqual([
      ['r-help', true],
      ['r-new', false],
      ['r-approval', false],
      ['r-failed', false],
      ['r-cancelled', false],
      ['r-system', false],
    ])
  })

  it('listPosts com cursor (data, id) não pula os do mesmo milissegundo', async () => {
    for (const id of ['post-a', 'post-b', 'post-c']) {
      await repos.feed.createPost({
        id,
        threadId: 'th1',
        type: 'message',
        authorKind: 'agent',
        text: id,
        createdAt: at(1),
      })
    }

    const page = await repos.feed.listPosts('th1', {
      after: at(1),
      afterId: 'post-a',
      limit: 5,
    })

    expect(page.map((p) => p.id)).toEqual(['post-b', 'post-c'])
    expect(
      await repos.feed.listPosts('th1', { after: at(1), limit: 5 }),
    ).toEqual([])
  })

  it('transaction desfaz planos e feed junto', async () => {
    await expect(
      repos.transaction(async (tx) => {
        await tx.feed.findOrCreateGeneral('c1', 'p1')
        await tx.plans.createDraft({
          companyId: 'c1',
          projectId: 'p1',
          chatId: 'chat-1',
          proposedByRunId: 'run-1',
          slug: 's',
          title: 'T',
          summary: '',
          estimateUsd: 0,
          estimateMinutes: 1,
          createdByUserId: 'u1',
          tasks: [],
        })
        throw new Error('desfaz')
      }),
    ).rejects.toThrow('desfaz')

    expect(repos.data.plans.size).toBe(0)
    expect(repos.data.feedThreads.size).toBe(0)
  })
})
