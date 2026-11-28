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
import { ConflictError } from '../errors.js'
import { UndoApproval } from './undo-approval.use-case.js'

const plus = (at: Date, ms: number) => new Date(at.getTime() + ms)
const DECIDED_AT = plus(APPROVAL_CREATED_AT, 3_600_000)

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let now: Date
let useCase: UndoApproval

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedApprovalWorld(repos)
  now = DECIDED_AT
  useCase = new UndoApproval({
    ...repos,
    ...approvalPeople,
    audit,
    clock: { now: () => now },
  })
})

/** Ana decide `a1` em `DECIDED_AT` (como o DecideApproval grava). */
const decided = (status: 'approved' | 'rejected', id = 'a1') =>
  repos.approvals.transition(id, ['pending'], {
    status,
    decidedByUserId: 'u-ana',
    decidedAt: DECIDED_AT,
    undoUntil: plus(DECIDED_AT, 30_000),
    rejectReason: status === 'rejected' ? 'Agora não' : null,
  })

const undo = (userId: string, approvalId = 'a1', companyId = 'acme') =>
  useCase.execute({ ...personOf(userId), companyId, approvalId })

describe('UndoApproval', () => {
  it('desfaz em 29 s e volta a pendente; em 30 s → 409 approval_undo_closed', async () => {
    await decided('approved')
    now = plus(DECIDED_AT, 29_000)

    const item = await undo('u-ana')

    expect(item).toMatchObject({ id: 'a1', status: 'pending' })
    for (const field of ['decidedBy', 'decidedAt', 'undoUntil']) {
      expect(item).not.toHaveProperty(field)
    }
    expect(await repos.approvals.findById('a1')).toMatchObject({
      status: 'pending',
      decidedByUserId: null,
      decidedAt: null,
      undoUntil: null,
      rejectReason: null,
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'u-ana',
        action: 'approval.undone',
        subjectType: 'ApprovalRequest',
        subjectId: 'a1',
        outcome: 'success',
        metadata: { type: 'hire', projectId: 'p1', from: 'approved' },
      },
    ])

    await decided('approved')
    now = plus(DECIDED_AT, 30_000)
    const late = undo('u-ana')
    await expect(late).rejects.toBeInstanceOf(ConflictError)
    await expect(late).rejects.toMatchObject({
      code: 'approval_undo_closed',
      message: 'Não dá mais para desfazer.',
    })
    expect((await repos.approvals.findById('a1'))?.status).toBe('approved')
  })

  it('desfaz uma recusa e apaga o motivo', async () => {
    await decided('rejected')

    const item = await undo('u-ana')

    expect(item.status).toBe('pending')
    expect(item).not.toHaveProperty('rejectReason')
    expect(audit.events[0]?.metadata).toMatchObject({ from: 'rejected' })
  })

  it('só quem decidiu desfaz', async () => {
    await decided('approved')

    await expect(undo('u-bruno')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
    expect((await repos.approvals.findById('a1'))?.status).toBe('approved')
  })

  it('pendente ou já executado não desfaz', async () => {
    await expect(undo('u-ana')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
    await decided('approved')
    await repos.approvals.transition('a1', ['approved'], { status: 'executed' })
    await expect(undo('u-ana')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
  })

  it('aprovado sem janela gravada não desfaz', async () => {
    await repos.approvals.transition('a1', ['pending'], {
      status: 'approved',
      decidedByUserId: 'u-ana',
      decidedAt: DECIDED_AT,
    })

    await expect(undo('u-ana')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
  })

  it('a execução ganhou a corrida entre a leitura e a volta → 409', async () => {
    await decided('approved')
    const transition = repos.approvals.transition
    repos.approvals.transition = async (id, from, patch, guard) => {
      await transition(id, ['approved'], { status: 'executed' })
      return transition(id, from, patch, guard)
    }

    await expect(undo('u-ana')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
    expect(audit.events).toEqual([])
  })

  it('não existe ou de outra empresa → 404', async () => {
    await decided('approved')

    for (const attempt of [
      () => undo('u-ana', 'nada'),
      () => undo('u-ana', 'a1', 'beta'),
    ]) {
      await expect(attempt()).rejects.toBeInstanceOf(AuthError)
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' })
    }
  })

  it('desfazer uma aprovação com Sempre para desmarca (nenhuma exceção depois)', async () => {
    await seedPermissionApproval(repos, permissionPayload())
    await repos.approvals.transition('a-perm', ['pending'], {
      status: 'approved',
      decidedByUserId: 'u-ana',
      decidedAt: DECIDED_AT,
      undoUntil: plus(DECIDED_AT, 30_000),
      payload: { ...permissionPayload(), always: true },
    })

    const item = await undo('u-ana', 'a-perm')

    expect(item).toMatchObject({
      status: 'pending',
      permission: { always: false },
      canAlways: true,
    })
    expect((await repos.approvals.findById('a-perm'))?.payload).toEqual({
      ...permissionPayload(),
      always: false,
    })
  })

  it('recusa já avisada ao runner (o varredor chegou entre a leitura e a volta) → 409 e nada volta', async () => {
    await seedPermissionApproval(repos)
    await repos.approvals.transition('a-perm', ['pending'], {
      status: 'rejected',
      decidedByUserId: 'u-ana',
      decidedAt: DECIDED_AT,
      undoUntil: plus(DECIDED_AT, 30_000),
    })
    // leu em 29,9 s; o varredor avisou o runner em 30 s; a volta grava em 30 s
    now = plus(DECIDED_AT, 29_900)
    const transition = repos.approvals.transition
    repos.approvals.transition = async (id, from, patch, guard) => {
      await repos.approvals.markRunnerNotified(id, plus(DECIDED_AT, 30_000))
      return transition(id, from, patch, guard)
    }

    await expect(undo('u-ana', 'a-perm')).rejects.toMatchObject({
      code: 'approval_undo_closed',
    })
    expect((await repos.approvals.findById('a-perm'))?.status).toBe('rejected')
    expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(true)
    expect(audit.events).toEqual([])
  })
})
