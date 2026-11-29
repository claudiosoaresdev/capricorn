import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  minutesFrom,
  NOW,
  seedAgentWorld,
  seedUser,
} from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaApprovalRepositories } from './prisma-approval.repository.ts'
import { createPrismaRunRepositories } from './prisma-run.repository.ts'

const prisma = createTestPrisma()
const { approvals } = createPrismaApprovalRepositories(prisma)
const { runs } = createPrismaRunRepositories(prisma)

const DAY = 24 * 60

let world: Awaited<ReturnType<typeof seedAgentWorld>>

function aHire(overrides = {}) {
  return {
    id: 'ap-1',
    companyId: world.companyId,
    projectId: world.projectId,
    type: 'hire' as const,
    requestedByAgentId: world.agentId,
    payload: { candidate: { name: 'Bia' } },
    expiresAt: minutesFrom(NOW, DAY),
    ...overrides,
  }
}

const decide = (status: 'approved' | 'rejected', by: string, at = NOW) => ({
  status,
  decidedByUserId: by,
  decidedAt: at,
  undoUntil: minutesFrom(at, 0.5),
})

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  await seedUser(prisma, {
    id: 'user-bruno',
    email: 'bruno@exemplo.com',
    name: 'Bruno',
  })
})
afterAll(() => prisma.$disconnect())

describe('approvals', () => {
  it('create nasce pending, opcional, com o payload, e findById lê de volta', async () => {
    const created = await approvals.create(aHire({ createdAt: NOW }))

    expect(created).toStrictEqual({
      id: 'ap-1',
      companyId: world.companyId,
      projectId: world.projectId,
      type: 'hire',
      status: 'pending',
      requestedByAgentId: world.agentId,
      runId: null,
      payload: { candidate: { name: 'Bia' } },
      optional: true,
      createdAt: NOW,
      expiresAt: minutesFrom(NOW, DAY),
      decidedByUserId: null,
      decidedAt: null,
      undoUntil: null,
      rejectReason: null,
      executedAt: null,
      failureReason: null,
      resultAgentId: null,
    })
    expect(await approvals.findById('ap-1')).toStrictEqual(created)
    expect(await approvals.findById('nada')).toBeNull()
  })

  it('transition só vale saindo do status esperado (a corrida tem um vencedor)', async () => {
    await approvals.create(aHire())

    const [a, b] = await Promise.all([
      approvals.transition(
        'ap-1',
        ['pending'],
        decide('approved', world.userId),
      ),
      approvals.transition(
        'ap-1',
        ['pending'],
        decide('rejected', 'user-bruno'),
      ),
    ])

    expect([a, b].filter(Boolean)).toHaveLength(1)
    const winner = (a ?? b)!
    expect(await approvals.findById('ap-1')).toStrictEqual(winner)
    expect(winner.decidedAt).toStrictEqual(NOW)
  })

  it('transition grava o patch (inclusive limpar o undoUntil) e respeita as guardas', async () => {
    await approvals.create(aHire())
    await approvals.transition(
      'ap-1',
      ['pending'],
      decide('approved', world.userId),
    )

    // outra pessoa não desfaz
    expect(
      await approvals.transition(
        'ap-1',
        ['approved'],
        { status: 'rejected' },
        { decidedByUserId: 'user-bruno' },
      ),
    ).toBeNull()
    // a janela ainda não fechou
    expect(
      await approvals.transition(
        'ap-1',
        ['approved'],
        { status: 'executed' },
        { undoUntilBefore: NOW },
      ),
    ).toBeNull()

    const executed = await approvals.transition(
      'ap-1',
      ['approved'],
      {
        status: 'executed',
        undoUntil: null,
        executedAt: minutesFrom(NOW, 1),
        resultAgentId: world.agentId,
        failureReason: null,
      },
      { undoUntilBefore: minutesFrom(NOW, 1) },
    )
    expect(executed).toMatchObject({
      status: 'executed',
      undoUntil: null,
      executedAt: minutesFrom(NOW, 1),
      resultAgentId: world.agentId,
    })
    // já saiu de approved
    expect(
      await approvals.transition('ap-1', ['approved'], { status: 'failed' }),
    ).toBeNull()

    const undone = await approvals.create(aHire({ id: 'ap-2' }))
    await approvals.transition(
      undone.id,
      ['pending'],
      decide('approved', world.userId),
    )
    expect(
      await approvals.transition(
        undone.id,
        ['approved'],
        { status: 'rejected', rejectReason: 'mudei de ideia' },
        { decidedByUserId: world.userId },
      ),
    ).toMatchObject({ status: 'rejected', rejectReason: 'mudei de ideia' })
  })

  it('transition troca o payload junto com a decisão (o "Sempre para" do pedido de permissão)', async () => {
    await approvals.create(aHire({ type: 'permission', optional: false }))

    const approved = await approvals.transition('ap-1', ['pending'], {
      ...decide('approved', world.userId),
      payload: { action: 'PUSH', always: true },
    })

    expect(approved?.payload).toStrictEqual({ action: 'PUSH', always: true })
    expect((await approvals.findById('ap-1'))?.payload).toStrictEqual({
      action: 'PUSH',
      always: true,
    })
  })

  it('listForCompany filtra pelos projetos da pessoa e traz decididos recentes', async () => {
    await prisma.project.create({
      data: { id: 'project-2', companyId: world.companyId, name: 'App' },
    })
    await prisma.agent.update({
      where: { id: world.agentId },
      data: {
        iconFace: 3,
        iconScheme: 'b',
        roleId: 'engineering.dev',
        rank: 'OPERATOR',
      },
    })
    const at = (min: number) => minutesFrom(NOW, min)
    // pendente antigo, pendente novo, decidido há 1 h, decidido há 25 h, expirado há 1 h, outro projeto
    await approvals.create(aHire({ id: 'p-old', createdAt: at(-300) }))
    await approvals.create(aHire({ id: 'p-new', createdAt: at(-10) }))
    await approvals.create(aHire({ id: 'd-recent', createdAt: at(-120) }))
    await approvals.transition(
      'd-recent',
      ['pending'],
      decide('approved', 'user-bruno', at(-60)),
    )
    await approvals.create(aHire({ id: 'd-old', createdAt: at(-2000) }))
    await approvals.transition(
      'd-old',
      ['pending'],
      decide('rejected', 'user-bruno', at(-25 * 60)),
    )
    await approvals.create(
      aHire({ id: 'x-recent', createdAt: at(-2000), expiresAt: at(-60) }),
    )
    await approvals.transition('x-recent', ['pending'], { status: 'expired' })
    await approvals.create(
      aHire({ id: 'x-old', createdAt: at(-4000), expiresAt: at(-25 * 60) }),
    )
    await approvals.transition('x-old', ['pending'], { status: 'expired' })
    await approvals.create(
      aHire({ id: 'other', projectId: 'project-2', createdAt: at(-5) }),
    )

    const since = minutesFrom(NOW, -DAY)
    const mine = await approvals.listForCompany(world.companyId, {
      projectIds: [world.projectId],
      decidedSince: since,
    })
    expect(mine.map((v) => v.id)).toStrictEqual([
      'p-new',
      'p-old',
      'd-recent',
      'x-recent',
    ])
    expect(mine[0]).toMatchObject({
      payload: { candidate: { name: 'Bia' } },
      project: { id: world.projectId, name: 'Site' },
      requestedBy: {
        id: world.agentId,
        name: 'Zé',
        iconFace: 3,
        iconScheme: 'b',
        rank: 'operator',
        roleId: 'engineering.dev',
      },
      decidedBy: null,
    })
    expect(mine[2]?.decidedBy).toStrictEqual({
      userId: 'user-bruno',
      name: 'Bruno',
    })

    const all = await approvals.listForCompany(world.companyId, {
      projectIds: null,
      decidedSince: since,
    })
    expect(all.map((v) => v.id)).toStrictEqual([
      'other',
      'p-new',
      'p-old',
      'd-recent',
      'x-recent',
    ])
    expect(
      await approvals.listForCompany(world.companyId, {
        projectIds: [],
        decidedSince: since,
      }),
    ).toStrictEqual([])
  })

  it('listForCompany traz os de alsoIds mesmo expirados há mais de 24 h, só nos projetos pedidos', async () => {
    await prisma.project.create({
      data: { id: 'project-2', companyId: world.companyId, name: 'App' },
    })
    const at = (min: number) => minutesFrom(NOW, min)
    for (const [id, projectId] of [
      ['x-blocking', world.projectId],
      ['x-old', world.projectId],
      ['x-other', 'project-2'],
    ] as const) {
      await approvals.create(
        aHire({ id, projectId, createdAt: at(-4000), expiresAt: at(-3000) }),
      )
      await approvals.transition(id, ['pending'], { status: 'expired' })
    }
    const since = minutesFrom(NOW, -DAY)

    const mine = await approvals.listForCompany(world.companyId, {
      projectIds: [world.projectId],
      decidedSince: since,
      alsoIds: ['x-blocking', 'x-other'],
    })
    expect(mine.map((v) => v.id)).toStrictEqual(['x-blocking'])
    expect(
      (
        await approvals.listForCompany(world.companyId, {
          projectIds: null,
          decidedSince: since,
        })
      ).map((v) => v.id),
    ).toStrictEqual([])
  })

  it('listForCompany mostra o id de quem decidiu quando a pessoa não existe mais', async () => {
    await approvals.create(aHire())
    await approvals.transition(
      'ap-1',
      ['pending'],
      decide('approved', 'user-sumido'),
    )

    const [view] = await approvals.listForCompany(world.companyId, {
      projectIds: null,
      decidedSince: minutesFrom(NOW, -DAY),
    })

    expect(view?.decidedBy).toStrictEqual({
      userId: 'user-sumido',
      name: 'user-sumido',
    })
  })

  it('listDue separa expirados e prontos para executar', async () => {
    const at = (min: number) => minutesFrom(NOW, min)
    await approvals.create(aHire({ id: 'pending-due', expiresAt: at(-1) }))
    await approvals.create(aHire({ id: 'pending-open', expiresAt: at(5) }))
    await approvals.create(aHire({ id: 'approved-due' }))
    await approvals.transition('approved-due', ['pending'], {
      status: 'approved',
      undoUntil: at(-1),
    })
    await approvals.create(aHire({ id: 'approved-open' }))
    await approvals.transition('approved-open', ['pending'], {
      status: 'approved',
      undoUntil: at(1),
    })
    await approvals.create(aHire({ id: 'rejected', expiresAt: at(-1) }))
    await approvals.transition('rejected', ['pending'], { status: 'rejected' })

    expect(await approvals.listDue(NOW)).toStrictEqual({
      expired: ['pending-due'],
      toExecute: ['approved-due'],
      toNotify: [],
    })
  })
})

describe('approvals: aviso ao runner', () => {
  const permission = (overrides = {}) =>
    aHire({
      type: 'permission' as const,
      payload: { action: 'PUSH' },
      ...overrides,
    })

  it('listDue.toNotify traz a permissão rejeitada depois do Desfazer e a expirada, ainda não avisadas', async () => {
    await approvals.create(permission({ id: 'rej-late' }))
    await approvals.create(permission({ id: 'rej-undo' }))
    await approvals.create(permission({ id: 'expired' }))
    await approvals.create(permission({ id: 'approved' }))
    await approvals.create(permission({ id: 'pending' }))
    await approvals.create(aHire({ id: 'hire-rej' }))
    await approvals.transition(
      'rej-late',
      ['pending'],
      decide('rejected', 'user-bruno', minutesFrom(NOW, -5)),
    )
    await approvals.transition(
      'rej-undo',
      ['pending'],
      decide('rejected', 'user-bruno', NOW),
    )
    await approvals.transition('expired', ['pending'], { status: 'expired' })
    await approvals.transition(
      'approved',
      ['pending'],
      decide('approved', 'user-bruno', minutesFrom(NOW, -5)),
    )
    await approvals.transition(
      'hire-rej',
      ['pending'],
      decide('rejected', 'user-bruno', minutesFrom(NOW, -5)),
    )

    const due = await approvals.listDue(NOW)

    expect([...due.toNotify].sort()).toStrictEqual(['expired', 'rej-late'])
    expect(due.toExecute).toStrictEqual(['approved'])
  })

  it('expirePendingOfRun expira só as permissões pendentes da execução, já avisadas, vencidas agora', async () => {
    for (const id of ['run-1', 'run-2']) {
      await runs.create({
        id,
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        chatId: null,
      })
    }
    await approvals.create(
      permission({ id: 'p-a', runId: 'run-1', createdAt: NOW }),
    )
    await approvals.create(
      permission({ id: 'p-b', runId: 'run-1', createdAt: minutesFrom(NOW, 1) }),
    )
    await approvals.create(permission({ id: 'p-dec', runId: 'run-1' }))
    await approvals.create(permission({ id: 'p-outra', runId: 'run-2' }))
    await approvals.create(aHire({ id: 'hire', runId: 'run-1' }))
    await approvals.transition(
      'p-dec',
      ['pending'],
      decide('approved', 'user-bruno', NOW),
    )
    const at = minutesFrom(NOW, 10)

    expect(await approvals.expirePendingOfRun('run-1', at)).toStrictEqual([
      'p-a',
      'p-b',
    ])

    for (const id of ['p-a', 'p-b']) {
      expect(await approvals.findById(id)).toMatchObject({
        status: 'expired',
        expiresAt: at,
      })
    }
    // ninguém avisa o runner de uma execução que já acabou
    expect((await approvals.listDue(at)).toNotify).toStrictEqual([])
    expect((await approvals.findById('p-dec'))!.status).toBe('approved')
    expect((await approvals.findById('p-outra'))!.status).toBe('pending')
    expect((await approvals.findById('hire'))!.status).toBe('pending')
    expect(await approvals.expirePendingOfRun('run-1', at)).toStrictEqual([])
  })

  it('markRunnerNotified vale uma vez só e tira o pedido de toNotify', async () => {
    await approvals.create(permission({ id: 'p-1' }))
    await approvals.transition('p-1', ['pending'], { status: 'expired' })

    expect(await approvals.markRunnerNotified('p-1', NOW)).toBe(true)
    expect(await approvals.markRunnerNotified('p-1', NOW)).toBe(false)
    expect((await approvals.listDue(NOW)).toNotify).toStrictEqual([])
  })

  it('markRunnerNotified só marca quem já está decidido: recusado fora do Desfazer, expirado ou executado', async () => {
    await approvals.create(permission({ id: 'pending' }))
    await approvals.create(permission({ id: 'rej-open' }))
    await approvals.create(permission({ id: 'rej-late' }))
    await approvals.create(permission({ id: 'approved' }))
    await approvals.create(permission({ id: 'executed' }))
    await approvals.transition(
      'rej-open',
      ['pending'],
      decide('rejected', 'user-bruno', NOW),
    )
    await approvals.transition(
      'rej-late',
      ['pending'],
      decide('rejected', 'user-bruno', minutesFrom(NOW, -5)),
    )
    await approvals.transition(
      'approved',
      ['pending'],
      decide('approved', 'user-bruno', minutesFrom(NOW, -5)),
    )
    await approvals.transition('executed', ['pending'], {
      status: 'executed',
    })

    // pendente (o Desfazer venceu) ou recusado ainda na janela: não marca
    expect(await approvals.markRunnerNotified('pending', NOW)).toBe(false)
    expect(await approvals.markRunnerNotified('rej-open', NOW)).toBe(false)
    expect(await approvals.markRunnerNotified('approved', NOW)).toBe(false)
    expect(await approvals.markRunnerNotified('rej-late', NOW)).toBe(true)
    expect(await approvals.markRunnerNotified('executed', NOW)).toBe(true)
  })

  it('transition com undoUntilAfter só vale com a janela ainda aberta', async () => {
    await approvals.create(permission({ id: 'p-1' }))
    await approvals.transition(
      'p-1',
      ['pending'],
      decide('rejected', world.userId),
    )

    expect(
      await approvals.transition(
        'p-1',
        ['rejected'],
        { status: 'pending' },
        { undoUntilAfter: minutesFrom(NOW, 0.5) },
      ),
    ).toBeNull()
    expect(
      await approvals.transition(
        'p-1',
        ['rejected'],
        { status: 'pending' },
        { undoUntilAfter: minutesFrom(NOW, 0.4) },
      ),
    ).toMatchObject({ status: 'pending' })
  })

  it('transition com runnerNotNotified não vale depois do aviso ao runner', async () => {
    await approvals.create(permission({ id: 'p-1' }))
    await approvals.create(permission({ id: 'p-2' }))
    for (const id of ['p-1', 'p-2']) {
      await approvals.transition(
        id,
        ['pending'],
        decide('rejected', world.userId, minutesFrom(NOW, -5)),
      )
    }
    await approvals.markRunnerNotified('p-1', NOW)

    expect(
      await approvals.transition(
        'p-1',
        ['rejected'],
        { status: 'pending' },
        { runnerNotNotified: true },
      ),
    ).toBeNull()
    expect(
      await approvals.transition(
        'p-2',
        ['rejected'],
        { status: 'pending' },
        { runnerNotNotified: true },
      ),
    ).toMatchObject({ status: 'pending' })
  })
})
