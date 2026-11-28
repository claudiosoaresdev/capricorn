import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import {
  APPROVAL_CREATED_AT,
  approvalPeople,
  permissionPayload,
  personOf,
  seedApprovalWorld,
  seedPermissionApproval,
} from '../../testing/approval-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { ConflictError, GoneError, UnprocessableError } from '../errors.js'
import { DecideApproval } from './decide-approval.use-case.js'

const plus = (at: Date, ms: number) => new Date(at.getTime() + ms)
const DECIDED_AT = plus(APPROVAL_CREATED_AT, 3_600_000)

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let now: Date
let useCase: DecideApproval

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedApprovalWorld(repos)
  now = DECIDED_AT
  useCase = new DecideApproval({
    ...repos,
    ...approvalPeople,
    audit,
    clock: { now: () => now },
  })
})

const decide = (
  userId: string,
  decision: 'approve' | 'reject',
  extra: {
    approvalId?: string
    companyId?: string
    reason?: string
    always?: boolean
  } = {},
) =>
  useCase.execute({
    ...personOf(userId),
    companyId: extra.companyId ?? 'acme',
    approvalId: extra.approvalId ?? 'a1',
    decision,
    reason: extra.reason,
    always: extra.always,
  })

describe('DecideApproval', () => {
  it('aprova: abre a janela de desfazer e devolve o item com quem decidiu', async () => {
    const item = await decide('u-ana', 'approve')

    expect(item).toMatchObject({
      id: 'a1',
      status: 'approved',
      decidedBy: { userId: 'u-ana', name: 'Ana' },
      decidedAt: DECIDED_AT.toISOString(),
      undoUntil: plus(DECIDED_AT, 30_000).toISOString(),
      hire: { name: 'Kim', squadName: 'Lançamentos' },
    })
    expect(item).not.toHaveProperty('rejectReason')
    expect(item.approvers.map((a) => a.userId)).toEqual([
      'u-ana',
      'u-bruno',
      'u-caio',
    ])
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'u-ana',
        action: 'approval.approved',
        subjectType: 'ApprovalRequest',
        subjectId: 'a1',
        outcome: 'success',
        metadata: { type: 'hire', projectId: 'p1' },
      },
    ])
  })

  it('recusa com motivo (o motivo fica no pedido)', async () => {
    const item = await decide('u-caio', 'reject', { reason: 'Agora não' })

    expect(item).toMatchObject({
      status: 'rejected',
      decidedBy: { userId: 'u-caio', name: 'Caio' },
      rejectReason: 'Agora não',
      undoUntil: plus(DECIDED_AT, 30_000).toISOString(),
    })
    expect(audit.events[0]).toMatchObject({
      action: 'approval.rejected',
      actorId: 'u-caio',
    })
  })

  it('recusa sem motivo', async () => {
    const item = await decide('u-bruno', 'reject')

    expect(item.status).toBe('rejected')
    expect(item).not.toHaveProperty('rejectReason')
  })

  it('aprovar descarta um motivo enviado', async () => {
    const item = await decide('u-ana', 'approve', { reason: 'Vai' })

    expect(item).not.toHaveProperty('rejectReason')
  })

  it('duas aprovações ao mesmo tempo: uma vale, a outra recebe 409', async () => {
    const results = await Promise.allSettled([
      decide('u-ana', 'approve'),
      decide('u-bruno', 'approve'),
    ])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const lost = results.find((r) => r.status === 'rejected')
    expect(lost).toMatchObject({
      reason: {
        code: 'approval_already_decided',
        message: 'Outra pessoa já decidiu este pedido.',
      },
    })
    expect((lost as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError)
    expect(audit.events).toHaveLength(1)
  })

  it('já decidido → 409', async () => {
    await decide('u-ana', 'reject')

    await expect(decide('u-bruno', 'approve')).rejects.toMatchObject({
      code: 'approval_already_decided',
    })
  })

  it('aprovar depois de 24 h → 410 e o pedido fica expirado, mesmo sem o varredor ter passado', async () => {
    now = plus(APPROVAL_CREATED_AT, 86_400_000)

    const attempt = decide('u-ana', 'approve')

    await expect(attempt).rejects.toBeInstanceOf(GoneError)
    await expect(attempt).rejects.toMatchObject({
      code: 'approval_expired',
      message: 'Este pedido expirou.',
    })
    expect((await repos.approvals.findById('a1'))?.status).toBe('expired')
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'system',
        action: 'approval.expired',
        subjectType: 'ApprovalRequest',
        subjectId: 'a1',
        outcome: 'success',
        metadata: { type: 'hire', projectId: 'p1' },
      },
    ])
  })

  it('pedido já expirado → 410 sem auditar de novo', async () => {
    await repos.approvals.transition('a1', ['pending'], { status: 'expired' })

    await expect(decide('u-ana', 'reject')).rejects.toMatchObject({
      code: 'approval_expired',
    })
    expect(audit.events).toEqual([])
  })

  it('pedido sumiu entre a decisão e a releitura → 404', async () => {
    repos.approvals.listForCompany = async () => []

    await expect(decide('u-ana', 'approve')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('não existe, de outra empresa ou membro de outro projeto → 404', async () => {
    for (const attempt of [
      () => decide('u-ana', 'approve', { approvalId: 'nada' }),
      () => decide('u-ana', 'approve', { companyId: 'beta' }),
      () => decide('u-duda', 'approve'),
      () => decide('u-duda', 'reject'),
    ]) {
      await expect(attempt()).rejects.toBeInstanceOf(AuthError)
      await expect(attempt()).rejects.toMatchObject({
        code: 'not_found',
        message: 'Pedido não encontrado.',
      })
    }
    expect((await repos.approvals.findById('a1'))?.status).toBe('pending')
  })

  describe('Sempre para', () => {
    beforeEach(async () => {
      await seedPermissionApproval(repos)
    })

    const permission = (
      userId: string,
      always?: boolean,
      decision: 'approve' | 'reject' = 'approve',
    ) => decide(userId, decision, { approvalId: 'a-perm', always })

    it('Dono aprova com always: grava no payload e o item mostra', async () => {
      const item = await permission('u-ana', true)

      expect(item).toMatchObject({
        status: 'approved',
        permission: { action: 'PUSH', always: true },
        canAlways: true,
      })
      expect((await repos.approvals.findById('a-perm'))?.payload).toEqual({
        ...permissionPayload(),
        always: true,
      })
    })

    it('aprovar sem always grava always falso', async () => {
      const item = await permission('u-bruno')

      expect(item.permission?.always).toBe(false)
      expect((await repos.approvals.findById('a-perm'))?.payload).toEqual({
        ...permissionPayload(),
        always: false,
      })
    })

    it('Membro com always → 403 forbidden e nada muda', async () => {
      const attempt = permission('u-caio', true)

      await expect(attempt).rejects.toBeInstanceOf(AuthError)
      await expect(attempt).rejects.toMatchObject({ code: 'forbidden' })
      expect(await repos.approvals.findById('a-perm')).toMatchObject({
        status: 'pending',
        payload: permissionPayload(),
      })
      expect(audit.events).toEqual([])
    })

    it('Membro aprova sem always e o item não deixa marcar', async () => {
      const item = await permission('u-caio')

      expect(item).toMatchObject({ status: 'approved', canAlways: false })
    })

    it('recusar não mexe no always', async () => {
      await permission('u-ana', undefined, 'reject')

      expect((await repos.approvals.findById('a-perm'))?.payload).toEqual(
        permissionPayload(),
      )
    })

    it('always em contratação → 422 always_not_allowed e nada muda', async () => {
      const attempt = decide('u-ana', 'approve', { always: true })

      await expect(attempt).rejects.toBeInstanceOf(UnprocessableError)
      await expect(attempt).rejects.toMatchObject({
        code: 'always_not_allowed',
        message: 'Este pedido não aceita Sempre para.',
      })
      expect((await repos.approvals.findById('a1'))?.status).toBe('pending')
    })
  })
})
