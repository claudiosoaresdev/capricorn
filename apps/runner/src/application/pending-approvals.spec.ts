import { describe, expect, it } from 'vitest'

import { PendingApprovals } from './pending-approvals.js'

const KEY = '11111111-1111-4111-8111-111111111111'
const OTHER_KEY = '22222222-2222-4222-8222-222222222222'

const resolved = (
  requestKey: string,
  runId: string,
  decision: 'allow' | 'deny',
  message: string | null = null,
) => ({
  type: 'approval.resolved' as const,
  approvalId: 'ap1',
  runId,
  requestKey,
  decision,
  message,
})

const settled = async (promise: Promise<unknown>): Promise<boolean> => {
  let done = false
  void promise.then(() => (done = true))
  await new Promise((r) => setTimeout(r, 0))
  return done
}

describe('PendingApprovals', () => {
  it('waits until the decision of the same request and run arrives', async () => {
    const pending = new PendingApprovals()
    const wait = pending.wait(KEY, 'r1', new AbortController().signal)
    expect(await settled(wait)).toBe(false)
    expect(pending.resolve(resolved(KEY, 'r1', 'deny', 'Agora não.'))).toBe(
      true,
    )
    await expect(wait).resolves.toEqual({
      decision: 'deny',
      message: 'Agora não.',
      byPerson: true,
    })
  })

  it('refuses a decision from another run and keeps waiting (Review Focus 4)', async () => {
    const pending = new PendingApprovals()
    const wait = pending.wait(KEY, 'r1', new AbortController().signal)
    expect(pending.resolve(resolved(KEY, 'r2', 'allow'))).toBe(false)
    expect(pending.resolve(resolved(OTHER_KEY, 'r1', 'allow'))).toBe(false)
    expect(await settled(wait)).toBe(false)
    expect(pending.resolve(resolved(KEY, 'r1', 'allow'))).toBe(true)
    await expect(wait).resolves.toEqual({
      decision: 'allow',
      message: null,
      byPerson: true,
    })
    // segunda decisão para o mesmo pedido: já não há espera
    expect(pending.resolve(resolved(KEY, 'r1', 'deny'))).toBe(false)
  })

  it('denies when the run is cancelled, before or during the wait', async () => {
    const pending = new PendingApprovals()
    await expect(pending.wait(KEY, 'r1', AbortSignal.abort())).resolves.toEqual(
      { decision: 'deny', message: null, byPerson: false },
    )
    const controller = new AbortController()
    const wait = pending.wait(OTHER_KEY, 'r1', controller.signal)
    controller.abort()
    await expect(wait).resolves.toEqual({
      decision: 'deny',
      message: null,
      byPerson: false,
    })
    expect(pending.resolve(resolved(OTHER_KEY, 'r1', 'allow'))).toBe(false)
  })

  it('failRun denies every wait of that run with the message and leaves the others', async () => {
    const pending = new PendingApprovals()
    const signal = new AbortController().signal
    const a = pending.wait(KEY, 'r1', signal)
    const b = pending.wait(OTHER_KEY, 'r2', signal)
    pending.failRun('r1', 'O pedido expirou.')
    await expect(a).resolves.toEqual({
      decision: 'deny',
      message: 'O pedido expirou.',
      byPerson: false,
    })
    expect(await settled(b)).toBe(false)
    expect(pending.resolve(resolved(KEY, 'r1', 'allow'))).toBe(false)
    expect(pending.resolve(resolved(OTHER_KEY, 'r2', 'allow'))).toBe(true)
    await expect(b).resolves.toEqual({
      decision: 'allow',
      message: null,
      byPerson: true,
    })
  })

  it('lists the runs that have a wait, once each', async () => {
    const pending = new PendingApprovals()
    const signal = new AbortController().signal
    expect(pending.waitingRuns()).toEqual([])
    const a = pending.wait(KEY, 'r1', signal)
    void pending.wait(OTHER_KEY, 'r1', signal)
    void pending.wait('33333333-3333-4333-8333-333333333333', 'r2', signal)
    expect(pending.waitingRuns()).toEqual(['r1', 'r2'])
    pending.resolve(resolved(KEY, 'r1', 'allow'))
    await a
    pending.failRun('r1', 'x')
    expect(pending.waitingRuns()).toEqual(['r2'])
  })
})
