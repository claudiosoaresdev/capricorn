import { describe, expect, it } from 'vitest'

import type { ApprovalResolvedCommand } from '@capricorn/agents'

import { PendingApprovals } from '../pending-approvals.js'
import { ResolveApproval } from './resolve-approval.use-case.js'

const KEY = '11111111-1111-4111-8111-111111111111'

const command = (runId: string): ApprovalResolvedCommand => ({
  id: 'c1',
  type: 'approval.resolved',
  payload: {
    type: 'approval.resolved',
    approvalId: 'ap1',
    runId,
    requestKey: KEY,
    decision: 'allow',
    message: null,
  },
})

describe('ResolveApproval', () => {
  it('hands the decision to the waiting request', async () => {
    const pending = new PendingApprovals()
    const wait = pending.wait(KEY, 'r1', new AbortController().signal)
    await new ResolveApproval(pending).execute(command('r1'))
    await expect(wait).resolves.toEqual({
      decision: 'allow',
      message: null,
      byPerson: true,
    })
  })

  it('ignores an unknown request (just confirms)', async () => {
    await expect(
      new ResolveApproval(new PendingApprovals()).execute(command('r1')),
    ).resolves.toBeUndefined()
  })
})
