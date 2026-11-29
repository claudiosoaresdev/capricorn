import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { createPrismaAgentRepositories } from '../create-prisma-agent-repositories.ts'
import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import {
  createPrismaPlanRepository,
  type NewPlan,
  type NewTask,
  PlanDraftConflictError,
  PlanSlugTakenError,
} from './prisma-plan.repository.ts'
import { createPrismaRunRepositories } from './prisma-run.repository.ts'

const prisma = createTestPrisma()
const { plans } = createPrismaPlanRepository(prisma)
const { runs } = createPrismaRunRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>
let chatId: string

async function aProposalRun(id: string) {
  await runs.create({
    id,
    companyId: world.companyId,
    projectId: world.projectId,
    agentId: world.agentId,
    chatId,
  })
  return id
}

/** Espera (sem prazo fixo) até um INSERT de plano neste banco estar esperando um lock. */
async function waitForInsertBlockedOnLock(): Promise<void> {
  for (;;) {
    const [{ waiting }] = await prisma.$queryRaw<[{ waiting: number }]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database()
        AND wait_event_type = 'Lock'
        AND query LIKE 'INSERT INTO "public"."Plan"%'`
    if (waiting > 0) return
    await new Promise((resolve) => setImmediate(resolve))
  }
}

function aPlan(overrides: Partial<NewPlan> = {}): NewPlan {
  return {
    companyId: world.companyId,
    projectId: world.projectId,
    chatId,
    proposedByRunId: 'run-p1',
    slug: 'login-por-codigo',
    title: 'Login por código',
    summary: 'Entrar com um código no e-mail.',
    estimateUsd: 1.25,
    estimateMinutes: 40,
    createdByUserId: world.userId,
    createdAt: NOW,
    ...overrides,
  }
}

function aTask(n: number, overrides: Partial<NewTask> = {}): NewTask {
  return {
    n,
    kind: 'work',
    title: `Tarefa ${n}`,
    acceptance: `Aceite ${n}`,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  chatId = (
    await prisma.chat.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        userId: world.userId,
      },
    })
  ).id
  await prisma.team.create({
    data: { id: 'team-1', companyId: world.companyId, sector: 'engineering' },
  })
  await prisma.squad.create({
    data: {
      id: 'squad-1',
      companyId: world.companyId,
      teamId: 'team-1',
      name: 'Alfa',
    },
  })
  await aProposalRun('run-p1')
})
afterAll(() => prisma.$disconnect())

describe('plans.createDraft', () => {
  it('creates the plan awaiting start with its tasks, in order', async () => {
    const plan = await plans.createDraft({
      ...aPlan(),
      tasks: [
        aTask(1, { squadId: 'squad-1' }),
        aTask(2, { squadId: 'squad-1', dependsOn: [1] }),
        aTask(3, { kind: 'verify', detail: 'Rodar os testes' }),
      ],
    })

    expect(plan).toStrictEqual({
      id: plan.id,
      companyId: world.companyId,
      projectId: world.projectId,
      chatId,
      proposedByRunId: 'run-p1',
      slug: 'login-por-codigo',
      title: 'Login por código',
      summary: 'Entrar com um código no e-mail.',
      status: 'awaiting_start',
      estimateUsd: 1.25,
      estimateMinutes: 40,
      createdByUserId: world.userId,
      startedByUserId: null,
      startedAt: null,
      finishedAt: null,
      cancelledByUserId: null,
      createdAt: NOW,
    })
    expect(await plans.findById(plan.id)).toStrictEqual(plan)
    expect(await plans.findById('nada')).toBeNull()

    const [listed] = await plans.listByProject(world.projectId)
    expect(listed!.tasks.map((t) => [t.n, t.kind, t.dependsOn])).toEqual([
      [1, 'work', []],
      [2, 'work', [1]],
      [3, 'verify', []],
    ])
    expect(listed!.tasks[2]).toStrictEqual({
      id: listed!.tasks[2]!.id,
      planId: plan.id,
      parentId: null,
      n: 3,
      kind: 'verify',
      title: 'Tarefa 3',
      acceptance: 'Aceite 3',
      detail: 'Rodar os testes',
      squadId: null,
      dependsOn: [],
      status: 'pending',
      leaderId: null,
      assigneeId: null,
      verifierId: null,
      attempts: 0,
      reworks: 0,
      outcome: null,
      outcomeNote: null,
      reworkNote: null,
      pendingRole: null,
      solo: false,
      round: 0,
      pausedApprovalId: null,
      failureReason: null,
      currentRunId: null,
      sessionId: null,
      startedAt: null,
      finishedAt: null,
      createdAt: listed!.tasks[2]!.createdAt,
      currentRun: null,
    })
  })

  it('createDraft replaces the awaiting_start plan of the same chat', async () => {
    const first = await plans.createDraft({ ...aPlan(), tasks: [aTask(1)] })
    await aProposalRun('run-p2')

    const second = await plans.createDraft({
      ...aPlan({ proposedByRunId: 'run-p2', slug: 'login-por-codigo-2' }),
      tasks: [aTask(1)],
    })

    expect((await plans.findById(first.id))?.status).toBe('replaced')
    expect(second.status).toBe('awaiting_start')
  })

  it('two proposals from the same run: the second replaces the first draft', async () => {
    const first = await plans.createDraft({ ...aPlan(), tasks: [aTask(1)] })

    const second = await plans.createDraft({
      ...aPlan({ slug: 'login-por-codigo-2' }),
      tasks: [aTask(1)],
    })

    expect((await plans.findById(first.id))?.status).toBe('replaced')
    expect(second).toMatchObject({
      proposedByRunId: 'run-p1',
      status: 'awaiting_start',
    })
  })

  it('does not replace a plan that already started, nor a draft of another chat', async () => {
    const started = await plans.createDraft({ ...aPlan(), tasks: [] })
    await plans.transitionPlan(started.id, ['awaiting_start'], {
      status: 'running',
    })
    await prisma.user.create({
      data: {
        id: 'user-bia',
        email: 'bia@x.com',
        name: 'Bia',
        passwordHash: 'h',
      },
    })
    const otherChat = await prisma.chat.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        userId: 'user-bia',
      },
    })
    await aProposalRun('run-p2')
    const other = await plans.createDraft({
      ...aPlan({
        proposedByRunId: 'run-p2',
        chatId: otherChat.id,
        slug: 'outro',
      }),
      tasks: [],
    })
    await aProposalRun('run-p3')

    await plans.createDraft({
      ...aPlan({ proposedByRunId: 'run-p3', slug: 'terceiro' }),
      tasks: [],
    })

    expect((await plans.findById(started.id))?.status).toBe('running')
    expect((await plans.findById(other.id))?.status).toBe('awaiting_start')
  })

  it('a concurrent draft of the same chat loses with PlanDraftConflictError', async () => {
    const repos = createPrismaAgentRepositories(prisma)
    await aProposalRun('run-p2')
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let inserted!: () => void
    const insertedA = new Promise<void>((resolve) => (inserted = resolve))

    // A grava o rascunho e segura a transação aberta; B tenta no mesmo chat e espera o índice
    const a = repos.transaction(async (tx) => {
      const plan = await tx.plans.createDraft({ ...aPlan(), tasks: [] })
      inserted()
      await gate
      return plan
    })
    await insertedA
    const b = plans.createDraft({
      ...aPlan({ proposedByRunId: 'run-p2', slug: 'outro' }),
      tasks: [],
    })
    // barreira explícita: só solta A quando o INSERT de B já está parado no lock do índice
    // (um rascunho por chat), esperando a transação de A — sem isso, sob carga, B podia chegar
    // depois do commit de A e substituir o rascunho em vez de perder
    await waitForInsertBlockedOnLock()
    release()

    const [resultA, resultB] = await Promise.allSettled([a, b])
    expect(resultA.status).toBe('fulfilled')
    expect(resultB).toMatchObject({
      status: 'rejected',
      reason: expect.any(PlanDraftConflictError),
    })
    expect(await prisma.plan.count()).toBe(1)
  })

  it('concurrent drafts of a chat always leave one awaiting_start', async () => {
    for (const i of [2, 3, 4, 5]) await aProposalRun(`run-p${i}`)

    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map((i) =>
        plans.createDraft({
          ...aPlan({ proposedByRunId: `run-p${i}`, slug: `p${i}` }),
          tasks: [],
        }),
      ),
    )

    for (const r of results) {
      if (r.status === 'rejected') {
        expect(r.reason).toBeInstanceOf(PlanDraftConflictError)
      }
    }
    expect(
      await prisma.plan.count({ where: { status: 'AWAITING_START' } }),
    ).toBe(1)
  })

  it('slug is unique per project', async () => {
    await plans.createDraft({ ...aPlan(), tasks: [aTask(1)] })
    await aProposalRun('run-p2')

    await expect(
      plans.createDraft({
        ...aPlan({ proposedByRunId: 'run-p2' }),
        tasks: [aTask(1)],
      }),
    ).rejects.toBeInstanceOf(PlanSlugTakenError)
    // tudo ou nada: o rascunho anterior não foi trocado
    const listed = await plans.listByProject(world.projectId)
    expect(listed.map((p) => p.status)).toEqual(['awaiting_start'])
    expect(await plans.listSlugs(world.projectId)).toEqual(['login-por-codigo'])
    expect(await plans.listSlugs('outro-projeto')).toEqual([])
  })

  it('other errors propagate', async () => {
    await expect(
      plans.createDraft({
        ...aPlan({ proposedByRunId: 'nao-existe' }),
        tasks: [],
      }),
    ).rejects.not.toBeInstanceOf(PlanSlugTakenError)
  })

  it('top-level task numbers do not repeat in a plan', async () => {
    await expect(
      plans.createDraft({ ...aPlan(), tasks: [aTask(1), aTask(1)] }),
    ).rejects.toThrow()
    expect(await plans.listByProject(world.projectId)).toEqual([])
  })

  it('works inside a unit of work, and is undone with it', async () => {
    const repos = createPrismaAgentRepositories(prisma)
    const plan = await repos.transaction((tx) =>
      tx.plans.createDraft({ ...aPlan(), tasks: [aTask(1)] }),
    )
    expect((await plans.findById(plan.id))?.status).toBe('awaiting_start')
    await aProposalRun('run-p2')

    await expect(
      repos.transaction(async (tx) => {
        await tx.plans.createDraft({
          ...aPlan({ proposedByRunId: 'run-p2', slug: 'outro' }),
          tasks: [aTask(1)],
        })
        throw new Error('desfaz')
      }),
    ).rejects.toThrow('desfaz')

    expect(await plans.listSlugs(world.projectId)).toEqual(['login-por-codigo'])
    expect((await plans.findById(plan.id))?.status).toBe('awaiting_start')
  })
})

describe('plans.listByProject and listActive', () => {
  it('lists newest first, with the current run of each task', async () => {
    const old = await plans.createDraft({
      ...aPlan({ createdAt: minutesFrom(NOW, -10), slug: 'velho' }),
      tasks: [aTask(1)],
    })
    await aProposalRun('run-p2')
    const recent = await plans.createDraft({
      ...aPlan({ proposedByRunId: 'run-p2', slug: 'novo' }),
      tasks: [aTask(1)],
    })
    const task = (await plans.listByProject(world.projectId))[0]!.tasks[0]!
    await runs.create({
      id: 'run-t1',
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: world.agentId,
      chatId: null,
      taskId: task.id,
      taskRole: 'work',
    })
    await plans.updateTask(task.id, { currentRunId: 'run-t1' })

    const listed = await plans.listByProject(world.projectId)

    expect(listed.map((p) => p.id)).toEqual([recent.id, old.id])
    expect(listed[0]!.tasks[0]!.currentRun).toMatchObject({
      id: 'run-t1',
      taskId: task.id,
      taskRole: 'work',
    })
  })

  it('listActive returns running, paused, no_credit and failed plans', async () => {
    const statuses = [
      'awaiting_start',
      'running',
      'paused',
      'no_credit',
      'failed',
      'completed',
      'cancelled',
      'replaced',
    ] as const
    for (const [i, status] of statuses.entries()) {
      await aProposalRun(`run-s${i}`)
      const plan = await plans.createDraft({
        ...aPlan({
          proposedByRunId: `run-s${i}`,
          slug: status,
          createdAt: minutesFrom(NOW, i),
        }),
        tasks: [aTask(1)],
      })
      await prisma.plan.update({
        where: { id: plan.id },
        data: { status: status.toUpperCase() as never },
      })
    }

    const active = await plans.listActive()

    expect(active.map((p) => p.slug)).toEqual([
      'running',
      'paused',
      'no_credit',
      'failed',
    ])
    expect(active[0]!.tasks).toHaveLength(1)
  })
})

describe('plans.transitionPlan', () => {
  it('applies the patch only from the given statuses; concurrent starts, one wins', async () => {
    const plan = await plans.createDraft({ ...aPlan(), tasks: [] })
    const start = () =>
      plans.transitionPlan(plan.id, ['awaiting_start'], {
        status: 'running',
        startedByUserId: world.userId,
        startedAt: NOW,
      })

    const results = await Promise.all([start(), start(), start()])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await plans.findById(plan.id)).toMatchObject({
      status: 'running',
      startedByUserId: world.userId,
      startedAt: NOW,
    })
    expect(
      await plans.transitionPlan(plan.id, ['running'], {
        status: 'cancelled',
        cancelledByUserId: world.userId,
        finishedAt: NOW,
      }),
    ).toBe(true)
    expect(await plans.findById(plan.id)).toMatchObject({
      status: 'cancelled',
      cancelledByUserId: world.userId,
      finishedAt: NOW,
    })
  })
})

describe('plans tasks', () => {
  let parentId: string

  beforeEach(async () => {
    await plans.createDraft({
      ...aPlan(),
      tasks: [aTask(1, { squadId: 'squad-1' }), aTask(2)],
    })
    parentId = (await plans.listByProject(world.projectId))[0]!.tasks[0]!.id
  })

  it('updateTask applies the patch; with a status guard loses to a concurrent change', async () => {
    expect(
      await plans.updateTask(parentId, {
        status: 'distributing',
        leaderId: world.agentId,
        attempts: 1,
        pendingRole: 'distribute',
        startedAt: NOW,
      }),
    ).toBe(true)

    const finish = () =>
      plans.updateTask(
        parentId,
        { status: 'working', outcome: 'rework', reworkNote: 'refaça' },
        { status: ['distributing'] },
      )
    const results = await Promise.all([finish(), finish()])

    expect(results.filter(Boolean)).toHaveLength(1)
    const task = (await plans.listByProject(world.projectId))[0]!.tasks[0]!
    expect(task).toMatchObject({
      status: 'working',
      leaderId: world.agentId,
      attempts: 1,
      outcome: 'rework',
      reworkNote: 'refaça',
      pendingRole: 'distribute',
      startedAt: NOW,
    })
    expect(
      await plans.updateTask(parentId, { status: 'done' }, { status: [] }),
    ).toBe(false)
    expect(await plans.updateTask('nada', { status: 'done' })).toBe(false)
  })

  it('updateTask guard on the current run: compare-and-set with status', async () => {
    await runs.create({
      id: 'run-t1',
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: world.agentId,
      chatId: null,
      taskId: parentId,
    })
    expect(
      await plans.updateTask(
        parentId,
        { status: 'working', currentRunId: 'run-t1' },
        { status: ['pending'], currentRunId: null },
      ),
    ).toBe(true)
    // outra execução: perde, mesmo com o status certo
    expect(
      await plans.updateTask(
        parentId,
        { status: 'reviewing' },
        { status: ['working'], currentRunId: 'run-velho' },
      ),
    ).toBe(false)
    expect(
      await plans.updateTask(
        parentId,
        { status: 'reviewing', currentRunId: null },
        { currentRunId: 'run-t1' },
      ),
    ).toBe(true)
    // campo undefined no patch não muda nada
    expect(
      await plans.updateTask(parentId, { leaderId: undefined, attempts: 2 }),
    ).toBe(true)
    const task = (await plans.listByProject(world.projectId))[0]!.tasks[0]!
    expect(task).toMatchObject({
      status: 'reviewing',
      currentRunId: null,
      attempts: 2,
    })
  })

  it('lists top-level tasks by n, then subtasks grouped by parent n and n', async () => {
    const tasks = (await plans.listByProject(world.projectId))[0]!.tasks
    const second = tasks.find((t) => t.n === 2)!
    // subtarefas da 2 antes das da 1, com datas fora de ordem
    await plans.createSubtasks(second.id, [
      { title: '2.1', detail: '', assigneeId: world.agentId, createdAt: NOW },
    ])
    await plans.createSubtasks(parentId, [
      {
        title: '1.1',
        detail: '',
        assigneeId: world.agentId,
        createdAt: minutesFrom(NOW, 5),
      },
      {
        title: '1.2',
        detail: '',
        assigneeId: world.agentId,
        createdAt: minutesFrom(NOW, -5),
      },
    ])

    const listed = (await plans.listByProject(world.projectId))[0]!.tasks

    expect(listed.map((t) => t.title)).toEqual([
      'Tarefa 1',
      'Tarefa 2',
      '1.1',
      '1.2',
      '2.1',
    ])
  })

  it('createSubtasks numbers children 1..k under the parent', async () => {
    await plans.updateTask(parentId, { reworks: 1 })

    const created = await plans.createSubtasks(parentId, [
      { title: 'Tela', detail: 'Fazer a tela', assigneeId: world.agentId },
      { title: 'API', detail: 'Fazer a rota', assigneeId: world.agentId },
    ])

    expect(created.map((t) => [t.n, t.kind, t.parentId, t.round])).toEqual([
      [1, 'subtask', parentId, 1],
      [2, 'subtask', parentId, 1],
    ])
    expect(created[0]).toMatchObject({
      title: 'Tela',
      detail: 'Fazer a tela',
      acceptance: '',
      squadId: 'squad-1',
      assigneeId: world.agentId,
      status: 'pending',
    })

    // nova rodada (depois de uma reprova): continua a numeração
    const more = await plans.createSubtasks(parentId, [
      { title: 'Ajuste', detail: '', assigneeId: world.agentId },
    ])
    expect(more.map((t) => t.n)).toEqual([3])

    await expect(
      plans.createSubtasks('nada', [
        { title: 'x', detail: '', assigneeId: world.agentId },
      ]),
    ).rejects.toThrow()
  })

  it('findTaskByRun finds the task of a run, current or not', async () => {
    await runs.create({
      id: 'run-t1',
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: world.agentId,
      chatId: null,
      taskId: parentId,
      taskRole: 'distribute',
    })

    expect((await plans.findTaskByRun('run-t1'))?.id).toBe(parentId)
    expect(await plans.findTaskByRun('run-p1')).toBeNull()
  })

  it('listAssigneeIds lists who delivered subtasks, once each', async () => {
    await prisma.agent.create({
      data: {
        id: 'agent-2',
        companyId: world.companyId,
        name: 'Iara',
        nameKey: 'iara',
      },
    })
    await plans.updateTask(parentId, { assigneeId: 'agent-2' })
    await plans.createSubtasks(parentId, [
      { title: 'a', detail: '', assigneeId: world.agentId },
      { title: 'b', detail: '', assigneeId: world.agentId },
    ])
    const planId = (await plans.listByProject(world.projectId))[0]!.id

    expect(await plans.listAssigneeIds(planId)).toEqual([world.agentId])
    expect(await plans.listAssigneeIds('nada')).toEqual([])
  })

  it('costByPlan sums the runs of every task of each plan, subtasks included', async () => {
    const [subtask] = await plans.createSubtasks(parentId, [
      { title: 'a', detail: '', assigneeId: world.agentId },
    ])
    const planId = (await plans.listByProject(world.projectId))[0]!.id
    const costs: [string, string | null, number][] = [
      ['run-a', parentId, 0.1],
      ['run-b', subtask!.id, 0.2],
      // a execução que propôs o plano (do chat) não conta
      ['run-c', null, 5],
    ]
    for (const [id, taskId, costUsd] of costs) {
      await runs.create({
        id,
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        chatId: null,
        taskId,
      })
      await runs.update(id, { costUsd })
    }

    expect(await plans.costByPlan([planId, 'nada'])).toStrictEqual(
      new Map([
        [planId, 0.3],
        ['nada', 0],
      ]),
    )
  })

  it('listBlockingApprovals lists paused tasks with an expired request, by the top task', async () => {
    const [subtask] = await plans.createSubtasks(parentId, [
      { title: 'a', detail: '', assigneeId: world.agentId },
    ])
    const plan = (await plans.listByProject(world.projectId))[0]!
    const other = plan.tasks.find((t) => t.n === 2 && t.parentId === null)!
    await plans.updateTask(subtask!.id, {
      status: 'paused_no_approval',
      pausedApprovalId: 'ap-1',
    })
    // pausada só exibindo a filha (sem pedido), e pedido de tarefa que já voltou: ficam de fora
    await plans.updateTask(parentId, { status: 'paused_no_approval' })
    await plans.updateTask(other.id, {
      status: 'working',
      pausedApprovalId: 'ap-2',
    })

    expect(await plans.listBlockingApprovals(world.companyId)).toStrictEqual([
      {
        approvalId: 'ap-1',
        planId: plan.id,
        projectId: world.projectId,
        task: { id: parentId, n: 1, title: 'Tarefa 1' },
      },
    ])
    await plans.updateTask(other.id, { status: 'paused_no_approval' })
    expect(
      (await plans.listBlockingApprovals(world.companyId)).map((b) => [
        b.approvalId,
        b.task.id,
      ]),
    ).toStrictEqual([
      // pela criação da tarefa: a 2 nasceu com o plano, a subtarefa depois
      ['ap-2', other.id],
      ['ap-1', parentId],
    ])
    expect(await plans.listBlockingApprovals('outra')).toStrictEqual([])
  })

  it('cancelOpenTasks cancels every open task and subtask of the plan, keeping the closed ones', async () => {
    const [a, b] = await plans.createSubtasks(parentId, [
      { title: 'a', detail: '', assigneeId: world.agentId },
      { title: 'b', detail: '', assigneeId: world.agentId },
    ])
    await plans.updateTask(a!.id, { status: 'done' })
    await plans.updateTask(b!.id, { status: 'failed' })
    await plans.updateTask(parentId, { status: 'working' })
    const plan = (await plans.listByProject(world.projectId))[0]!

    expect(await plans.cancelOpenTasks(plan.id)).toBe(2)
    expect(
      (await plans.listByProject(world.projectId))[0]!.tasks.map((t) => [
        t.parentId === null ? t.n : -t.n,
        t.status,
      ]),
    ).toStrictEqual([
      [1, 'cancelled'],
      [2, 'cancelled'],
      [-1, 'done'],
      [-2, 'failed'],
    ])
    expect(await plans.cancelOpenTasks(plan.id)).toBe(0)
  })

  it('countWaitingLeader counts the tasks waiting for a leader, by squad', async () => {
    const plan = (await plans.listByProject(world.projectId))[0]!
    await plans.updateTask(parentId, { status: 'waiting_leader' })
    // sem squad não conta
    await plans.updateTask(plan.tasks[1]!.id, { status: 'waiting_leader' })

    expect(await plans.countWaitingLeader(world.companyId)).toStrictEqual(
      new Map([['squad-1', 1]]),
    )
    expect(await plans.countWaitingLeader('outra')).toStrictEqual(new Map())
  })

  it('deleting the chat removes its plans and tasks', async () => {
    await prisma.chat.deleteMany()

    expect(await prisma.plan.count()).toBe(0)
    expect(await prisma.task.count()).toBe(0)
  })
})
