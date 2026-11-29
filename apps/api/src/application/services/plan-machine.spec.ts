import { describe, expect, it } from 'vitest'

import { MAX_REWORKS, MAX_TASK_ATTEMPTS } from '@capricorn/agents'

import { systemPostText } from './feed-posts.js'
import {
  type MachineAction,
  type MachineContext,
  type MachineRun,
  type MachineTask,
  NO_STEP_RESULT_REASON,
  reworksReason,
  stepPlan,
} from './plan-machine.js'

const SQUAD = 'squad-1'
const SOLO_SQUAD = 'squad-solo'

const run = (over: Partial<MachineRun> = {}): MachineRun => ({
  id: 'run-1',
  agentId: 'iara',
  status: 'completed',
  role: 'distribute',
  error: null,
  text: '',
  sessionId: null,
  ...over,
})

const task = (over: Partial<MachineTask> = {}): MachineTask => ({
  id: 't1',
  parentId: null,
  n: 1,
  title: 'Tela de ajuda',
  kind: 'work',
  status: 'pending',
  dependsOn: [],
  solo: false,
  round: 0,
  squadId: SQUAD,
  assigneeId: null,
  leaderId: null,
  verifierId: null,
  attempts: 0,
  reworks: 0,
  outcome: null,
  outcomeNote: null,
  reworkNote: null,
  failureReason: null,
  pendingRole: null,
  pausedApprovalId: null,
  currentRun: null,
  ...over,
})

const sub = (over: Partial<MachineTask> = {}): MachineTask =>
  task({
    id: 's1',
    parentId: 't1',
    n: 1,
    title: 'Montar a tela',
    kind: 'subtask',
    assigneeId: 'vex',
    ...over,
  })

const ctx = (over: Partial<MachineContext> = {}): MachineContext => ({
  capriId: 'capri',
  leaderOf: new Map([
    [SQUAD, 'iara'],
    [SOLO_SQUAD, 'solo'],
  ]),
  squadSize: new Map([
    [SQUAD, 3],
    [SOLO_SQUAD, 1],
  ]),
  agentSquad: new Map<string, string | null>([
    ['iara', SQUAD],
    ['vex', SQUAD],
    ['nina', SQUAD],
    ['solo', SOLO_SQUAD],
    ['rui', 'squad-2'],
    ['capri', null],
  ]),
  creditBlocked: () => false,
  verifierCandidate: 'rui',
  agentNames: new Map([
    ['iara', 'Iara'],
    ['vex', 'Vex'],
    ['nina', 'Nina'],
    ['solo', 'Solo'],
    ['rui', 'Rui'],
    ['capri', 'Capri'],
  ]),
  squadNames: new Map([
    [SQUAD, 'Lançamentos'],
    [SOLO_SQUAD, 'Sozinhos'],
  ]),
  ...over,
})

const ofKind = <K extends MachineAction['kind']>(
  actions: readonly MachineAction[],
  kind: K,
) =>
  actions.filter(
    (a): a is Extract<MachineAction, { kind: K }> => a.kind === kind,
  )

const dispatches = (actions: readonly MachineAction[]) =>
  ofKind(actions, 'dispatch')

const updateOf = (actions: readonly MachineAction[], taskId: string) =>
  ofKind(actions, 'update').find((a) => a.taskId === taskId)

const failedPost = (title: string) => ({
  kind: 'post',
  taskId: expect.any(String),
  type: 'system',
  text: systemPostText.failed(title, MAX_TASK_ATTEMPTS),
  authorAgentId: null,
})

describe('stepPlan · work task start', () => {
  it('work pending without leader → waiting_leader', () => {
    const { actions } = stepPlan(
      [task()],
      ctx({ leaderOf: new Map([[SQUAD, null]]) }),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'pending',
        runId: null,
        patch: { status: 'waiting_leader' },
      },
      {
        kind: 'post',
        taskId: 't1',
        type: 'system',
        text: systemPostText.waitingLeader,
        authorAgentId: null,
      },
    ])
  })

  it('work waiting_leader still without leader posts nothing again', () => {
    const { actions } = stepPlan(
      [task({ status: 'waiting_leader' })],
      ctx({ leaderOf: new Map([[SQUAD, null]]) }),
    )
    expect(actions).toEqual([])
  })

  it('work task whose squad is gone (or unknown) waits for a leader', () => {
    expect(
      updateOf(stepPlan([task({ squadId: null })], ctx()).actions, 't1')?.patch,
    ).toEqual({ status: 'waiting_leader' })
    expect(
      updateOf(stepPlan([task({ squadId: 'unknown' })], ctx()).actions, 't1')
        ?.patch,
    ).toEqual({ status: 'waiting_leader' })
  })

  it('work pending with leader in a squad of one → solo, spawnSolo and working', () => {
    const { actions } = stepPlan([task({ squadId: SOLO_SQUAD })], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'pending',
        runId: null,
        patch: { leaderId: 'solo', solo: true, status: 'working' },
      },
      { kind: 'spawnSolo', parentId: 't1', assigneeId: 'solo' },
    ])
  })

  it('work pending with leader in a bigger squad → distributing, handoff and dispatch distribute', () => {
    const { actions, planStatus } = stepPlan([task()], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'pending',
        runId: null,
        patch: { leaderId: 'iara', solo: false, status: 'distributing' },
      },
      {
        kind: 'post',
        taskId: 't1',
        type: 'system',
        text: systemPostText.handoffToLeader('Iara', 'Lançamentos'),
        authorAgentId: null,
      },
      {
        kind: 'dispatch',
        taskId: 't1',
        role: 'distribute',
        agentId: 'iara',
        resume: false,
        note: null,
      },
    ])
    expect(planStatus).toBe('running')
  })

  it('work waiting_leader resumes on its own when the squad gets a leader', () => {
    const { actions } = stepPlan([task({ status: 'waiting_leader' })], ctx())
    expect(updateOf(actions, 't1')).toMatchObject({
      from: 'waiting_leader',
      patch: { leaderId: 'iara', status: 'distributing' },
    })
    expect(dispatches(actions)).toHaveLength(1)
  })

  it('work pending waits until every dependency is done', () => {
    const one = task({ status: 'working', leaderId: 'iara' })
    const two = task({ id: 't2', n: 2, dependsOn: [1] })
    expect(stepPlan([one, two], ctx()).actions).toEqual([])
    const missing = task({ id: 't2', n: 2, dependsOn: [7] })
    expect(stepPlan([missing], ctx()).actions).toEqual([])
  })

  it('names fall back to the id when the context has no name', () => {
    const { actions } = stepPlan(
      [task()],
      ctx({ agentNames: new Map(), squadNames: new Map() }),
    )
    expect(ofKind(actions, 'post')[0]?.text).toBe(
      systemPostText.handoffToLeader('iara', SQUAD),
    )
  })
})

describe('stepPlan · work task distributing', () => {
  const distributing = (over: Partial<MachineTask> = {}) =>
    task({
      status: 'distributing',
      leaderId: 'iara',
      currentRun: run({ sessionId: 'sess-1' }),
      ...over,
    })

  it('work distributing with completed run and subtasks of this round → working', () => {
    const { actions } = stepPlan(
      [
        distributing({ attempts: 1, reworkNote: 'refazer' }),
        sub({ status: 'pending' }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't1')).toEqual({
      kind: 'update',
      taskId: 't1',
      from: 'distributing',
      runId: 'run-1',
      patch: {
        currentRunId: null,
        sessionId: 'sess-1',
        status: 'working',
        attempts: 0,
        reworkNote: null,
      },
    })
  })

  it('subtasks wait while the leader is still distributing', () => {
    const { actions } = stepPlan(
      [distributing({ currentRun: run({ status: 'running' }) }), sub()],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('work distributing completed without any subtask of this round → failure (Review Focus 3)', () => {
    const { actions } = stepPlan(
      [distributing({ reworks: 1 }), sub({ status: 'done', round: 0 })],
      ctx(),
    )
    expect(updateOf(actions, 't1')?.patch).toEqual({
      currentRunId: null,
      sessionId: 'sess-1',
      attempts: 1,
      outcome: null,
      outcomeNote: null,
    })
    expect(dispatches(actions)).toEqual([
      {
        kind: 'dispatch',
        taskId: 't1',
        role: 'distribute',
        agentId: 'iara',
        resume: true,
        note: null,
      },
    ])
  })

  it('work distributing with failed run → failure', () => {
    const { actions, planStatus } = stepPlan(
      [
        distributing({
          attempts: 1,
          currentRun: run({ status: 'failed', error: 'quebrou' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't1')?.patch).toEqual({
      currentRunId: null,
      status: 'failed',
      failureReason: 'quebrou',
    })
    expect(ofKind(actions, 'post')).toEqual([failedPost('Tela de ajuda')])
    expect(dispatches(actions)).toEqual([])
    expect(planStatus).toBe('failed')
  })

  it('retried distribute carries the rework note', () => {
    const { actions } = stepPlan(
      [distributing({ reworks: 1, reworkNote: 'faltou o rodapé' })],
      ctx(),
    )
    expect(dispatches(actions)[0]?.note).toBe('faltou o rodapé')
  })
})

describe('stepPlan · work task with subtasks', () => {
  const working = (over: Partial<MachineTask> = {}) =>
    task({ status: 'working', leaderId: 'iara', ...over })

  it('work working with a failed subtask → failed with the subtask reason', () => {
    const { actions } = stepPlan(
      [
        working(),
        sub({ status: 'failed', failureReason: 'sem saída' }),
        sub({
          id: 's2',
          n: 2,
          status: 'working',
          currentRun: run({ id: 'r2', status: 'running', role: 'work' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'failed', failureReason: 'sem saída' },
      },
    ])
  })

  it('work working with a paused subtask → same paused status, siblings keep going', () => {
    const { actions, planStatus } = stepPlan(
      [
        working(),
        sub({
          status: 'paused_no_approval',
          pendingRole: 'work',
          pausedApprovalId: 'ap-1',
        }),
        sub({ id: 's2', n: 2, assigneeId: 'nina' }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 's2',
        from: 'pending',
        runId: null,
        patch: { status: 'working' },
      },
      {
        kind: 'dispatch',
        taskId: 's2',
        role: 'work',
        agentId: 'nina',
        resume: false,
        note: null,
      },
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'paused_no_approval' },
      },
    ])
    expect(planStatus).toBe('paused')
  })

  it('a subtask without credit shows the mother as paused_no_credit', () => {
    const { actions, planStatus } = stepPlan(
      [working(), sub({ status: 'paused_no_credit', pendingRole: 'work' })],
      ctx({ creditBlocked: () => true }),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'paused_no_credit' },
      },
    ])
    expect(planStatus).toBe('no_credit')
  })

  it('a displayed pause goes back to working when the subtask resumes', () => {
    const { actions } = stepPlan(
      [
        working({ status: 'paused_no_approval' }),
        sub({
          status: 'working',
          currentRun: run({ status: 'running', role: 'work' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'paused_no_approval',
        runId: null,
        patch: { status: 'working' },
      },
    ])
  })

  it('a displayed pause stays while the subtask is still paused', () => {
    const { actions } = stepPlan(
      [
        working({ status: 'paused_no_credit' }),
        sub({ status: 'paused_no_credit', pendingRole: 'work' }),
      ],
      ctx({ creditBlocked: () => true }),
    )
    expect(actions).toEqual([])
  })

  it('work working without subtasks of this round yet waits', () => {
    const { actions } = stepPlan(
      [working({ solo: true, reworks: 1 }), sub({ status: 'done', round: 0 })],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('work working, all subtasks done, solo → done without a review run', () => {
    const { actions } = stepPlan(
      [
        working({ solo: true, leaderId: 'solo', squadId: SOLO_SQUAD }),
        sub({ status: 'done', assigneeId: 'solo' }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'done' },
      },
    ])
  })

  it('work working, all subtasks done, not solo → reviewing and dispatch review to the leader', () => {
    const { actions } = stepPlan(
      [
        working(),
        sub({ status: 'done' }),
        sub({ id: 's2', n: 2, status: 'done' }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'reviewing' },
      },
      {
        kind: 'dispatch',
        taskId: 't1',
        role: 'review',
        agentId: 'iara',
        resume: false,
        note: null,
      },
    ])
  })

  it('the last subtask finishing moves the mother in the same step (children before mothers)', () => {
    const { actions } = stepPlan(
      [
        working(),
        sub({
          status: 'working',
          currentRun: run({ role: 'work', agentId: 'vex', text: 'Pronto.' }),
        }),
      ],
      ctx(),
    )
    expect(actions.map((a) => a.kind)).toEqual([
      'update',
      'post',
      'update',
      'dispatch',
    ])
    expect(updateOf(actions, 't1')?.patch).toEqual({ status: 'reviewing' })
  })
})

describe('stepPlan · work task reviewing', () => {
  const reviewing = (over: Partial<MachineTask> = {}) =>
    task({
      status: 'reviewing',
      leaderId: 'iara',
      currentRun: run({ role: 'review', text: 'Ficou bom.' }),
      ...over,
    })

  it('work reviewing, outcome done → done and report by the leader', () => {
    const { actions } = stepPlan([reviewing({ outcome: 'done' })], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'reviewing',
        runId: 'run-1',
        patch: { currentRunId: null, status: 'done' },
      },
      {
        kind: 'post',
        taskId: 't1',
        type: 'report',
        text: 'Ficou bom.',
        authorAgentId: 'iara',
      },
    ])
  })

  it('work reviewing, outcome rework below MAX_REWORKS → distributing with the note', () => {
    const { actions } = stepPlan(
      [
        reviewing({
          outcome: 'rework',
          outcomeNote: 'Falta o rodapé',
          attempts: 1,
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't1')?.patch).toEqual({
      currentRunId: null,
      reworks: 1,
      reworkNote: 'Falta o rodapé',
      outcome: null,
      outcomeNote: null,
      attempts: 0,
      leaderId: 'iara',
      solo: false,
      status: 'distributing',
    })
    expect(dispatches(actions)).toEqual([
      {
        kind: 'dispatch',
        taskId: 't1',
        role: 'distribute',
        agentId: 'iara',
        resume: false,
        note: 'Falta o rodapé',
      },
    ])
  })

  it('third rework fails the task', () => {
    const { actions, planStatus } = stepPlan(
      [
        reviewing({
          outcome: 'rework',
          outcomeNote: 'De novo',
          reworks: MAX_REWORKS,
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'reviewing',
        runId: 'run-1',
        patch: {
          currentRunId: null,
          status: 'failed',
          failureReason: reworksReason(MAX_REWORKS + 1),
          // a nota fica para o "Tentar de novo" abrir a rodada seguinte com ela
          reworkNote: 'De novo',
        },
      },
      {
        kind: 'post',
        taskId: 't1',
        type: 'system',
        text: 'Tela de ajuda falhou depois de 3 reprovas',
        authorAgentId: null,
      },
    ])
    expect(reworksReason(3)).toBe('3 reprovas')
    expect(planStatus).toBe('failed')
  })

  it('work reviewing, completed without outcome → failure', () => {
    const { actions } = stepPlan([reviewing()], ctx())
    expect(updateOf(actions, 't1')?.patch).toMatchObject({ attempts: 1 })
    expect(dispatches(actions)).toEqual([
      expect.objectContaining({
        role: 'review',
        agentId: 'iara',
        resume: true,
      }),
    ])
  })

  it('work reviewing, failed run → failure', () => {
    const { actions } = stepPlan(
      [
        reviewing({
          attempts: 1,
          currentRun: run({ role: 'review', status: 'failed' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't1')?.patch).toEqual({
      currentRunId: null,
      status: 'failed',
      failureReason: NO_STEP_RESULT_REASON,
    })
  })

  it('assign to a member moved out is never produced (rework uses the leader of now)', () => {
    const { actions } = stepPlan(
      [
        reviewing({
          outcome: 'rework',
          outcomeNote: 'x',
          leaderId: 'old-leader',
        }),
      ],
      ctx({ leaderOf: new Map([[SQUAD, 'nina']]) }),
    )
    expect(updateOf(actions, 't1')?.patch).toMatchObject({ leaderId: 'nina' })
    expect(dispatches(actions).map((d) => d.agentId)).toEqual(['nina'])
    expect(JSON.stringify(actions)).not.toContain('"agentId":"old-leader"')
  })

  it('rework when the squad lost its leader → waiting_leader with the note kept', () => {
    const { actions } = stepPlan(
      [reviewing({ outcome: 'rework', outcomeNote: 'x' })],
      ctx({ leaderOf: new Map() }),
    )
    expect(updateOf(actions, 't1')?.patch).toMatchObject({
      status: 'waiting_leader',
      reworkNote: 'x',
    })
    expect(dispatches(actions)).toEqual([])
    const later = stepPlan(
      [task({ status: 'waiting_leader', reworks: 1, reworkNote: 'x' })],
      ctx(),
    )
    expect(dispatches(later.actions)[0]?.note).toBe('x')
  })
})

describe('stepPlan · subtask', () => {
  const mother = task({ status: 'working', leaderId: 'iara' })

  it('subtask pending → working and dispatch work to the assignee', () => {
    const { actions } = stepPlan([mother, sub()], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 's1',
        from: 'pending',
        runId: null,
        patch: { status: 'working' },
      },
      {
        kind: 'dispatch',
        taskId: 's1',
        role: 'work',
        agentId: 'vex',
        resume: false,
        note: null,
      },
    ])
  })

  it('solo subtask carries the rework note of the mother', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'working',
          solo: true,
          leaderId: 'solo',
          squadId: SOLO_SQUAD,
          reworks: 1,
          reworkNote: 'Falta o rodapé',
        }),
        sub({ assigneeId: 'solo', round: 1 }),
      ],
      ctx(),
    )
    expect(dispatches(actions)[0]).toMatchObject({
      agentId: 'solo',
      note: 'Falta o rodapé',
    })
  })

  it('subtask of a mother that failed or was cancelled is not dispatched', () => {
    expect(
      stepPlan([task({ status: 'failed' }), sub()], ctx()).actions,
    ).toEqual([])
    expect(
      stepPlan([task({ status: 'cancelled' }), sub()], ctx()).actions,
    ).toEqual([])
  })

  it('subtask working, completed run → done and report by the assignee', () => {
    const { actions } = stepPlan(
      [
        mother,
        sub({
          status: 'working',
          currentRun: run({
            role: 'work',
            agentId: 'vex',
            text: 'Fiz a tela.',
            sessionId: 's',
          }),
        }),
        sub({
          id: 's2',
          n: 2,
          status: 'working',
          currentRun: run({ id: 'r2', status: 'queued', role: 'work' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 's1',
        from: 'working',
        runId: 'run-1',
        patch: { currentRunId: null, sessionId: 's', status: 'done' },
      },
      {
        kind: 'post',
        taskId: 's1',
        type: 'report',
        text: 'Fiz a tela.',
        authorAgentId: 'vex',
      },
    ])
  })

  it('pending subtask under a displayed pause is still dispatched', () => {
    const shown = stepPlan(
      [
        task({ status: 'paused_no_approval', leaderId: 'iara' }),
        sub({
          status: 'paused_no_approval',
          pendingRole: 'work',
          pausedApprovalId: 'ap',
        }),
        sub({ id: 's2', n: 2, assigneeId: 'nina' }),
      ],
      ctx(),
    )
    expect(dispatches(shown.actions)).toEqual([
      expect.objectContaining({ taskId: 's2', agentId: 'nina' }),
    ])
    const noCredit = stepPlan(
      [task({ status: 'paused_no_credit', leaderId: 'iara' }), sub()],
      ctx({ creditBlocked: () => true }),
    )
    expect(updateOf(noCredit.actions, 's1')?.patch).toEqual({
      status: 'paused_no_credit',
      pendingRole: 'work',
    })
  })

  it('pending subtask of a mother paused on its own step waits', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'paused_no_approval',
          leaderId: 'iara',
          pendingRole: 'review',
          pausedApprovalId: 'ap',
        }),
        sub(),
      ],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('never dispatches without an agent and leaves the task as is', () => {
    expect(
      stepPlan([mother, sub({ assigneeId: null })], ctx()).actions,
    ).toEqual([])
    expect(
      stepPlan(
        [task({ status: 'working', leaderId: null }), sub({ status: 'done' })],
        ctx(),
      ).actions,
    ).toEqual([])
  })

  it('a subtask paused without credit resumes only while the mother follows her children', () => {
    for (const status of ['failed', 'cancelled'] as const) {
      const { actions } = stepPlan(
        [
          task({ status, leaderId: 'iara' }),
          sub({ status: 'paused_no_credit', pendingRole: 'work' }),
        ],
        ctx(),
      )
      expect(actions).toEqual([])
    }
    const open = stepPlan(
      [
        task({ status: 'paused_no_credit', leaderId: 'iara' }),
        sub({ status: 'paused_no_credit', pendingRole: 'work' }),
      ],
      ctx(),
    )
    expect(dispatches(open.actions)).toEqual([
      expect.objectContaining({ taskId: 's1', agentId: 'vex', resume: true }),
    ])
  })
})

describe('stepPlan · verify', () => {
  const work1 = task({ status: 'done', leaderId: 'iara' })
  const work2 = task({
    id: 't2',
    n: 2,
    status: 'done',
    leaderId: 'iara',
    reworks: 1,
  })
  const verify = (over: Partial<MachineTask> = {}) =>
    task({
      id: 'v',
      n: 3,
      title: 'Verificar os critérios',
      kind: 'verify',
      squadId: null,
      dependsOn: [1, 2],
      ...over,
    })

  it('verify pending without reviewer → waiting_reviewer (post once)', () => {
    const { actions } = stepPlan(
      [work1, work2, verify()],
      ctx({ verifierCandidate: null }),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 'v',
        from: 'pending',
        runId: null,
        patch: { status: 'waiting_reviewer' },
      },
      {
        kind: 'post',
        taskId: 'v',
        type: 'system',
        text: systemPostText.waitingReviewer,
        authorAgentId: null,
      },
    ])
    expect(
      stepPlan(
        [work1, work2, verify({ status: 'waiting_reviewer' })],
        ctx({ verifierCandidate: null }),
      ).actions,
    ).toEqual([])
  })

  it('verify pending with reviewer → working and dispatch verify', () => {
    const { actions } = stepPlan([work1, work2, verify()], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 'v',
        from: 'pending',
        runId: null,
        patch: { verifierId: 'rui', assigneeId: 'rui', status: 'working' },
      },
      {
        kind: 'dispatch',
        taskId: 'v',
        role: 'verify',
        agentId: 'rui',
        resume: false,
        note: null,
      },
    ])
  })

  it('verify waiting_reviewer keeps the reviewer it already had', () => {
    const { actions } = stepPlan(
      [
        work1,
        work2,
        verify({ status: 'waiting_reviewer', verifierId: 'nina' }),
      ],
      ctx({ verifierCandidate: null }),
    )
    expect(dispatches(actions)[0]?.agentId).toBe('nina')
  })

  it('verify pending waits for its dependencies', () => {
    expect(
      stepPlan(
        [work1, task({ id: 't2', n: 2, status: 'reviewing' }), verify()],
        ctx(),
      ).actions,
    ).toEqual([])
  })

  it('verify working, outcome done → done and verifiedBy post', () => {
    const { actions } = stepPlan(
      [
        work1,
        work2,
        verify({
          status: 'working',
          verifierId: 'rui',
          assigneeId: 'rui',
          outcome: 'done',
          currentRun: run({ role: 'verify', agentId: 'rui' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 'v',
        from: 'working',
        runId: 'run-1',
        patch: { currentRunId: null, status: 'done' },
      },
      {
        kind: 'post',
        taskId: 'v',
        type: 'system',
        text: systemPostText.verifiedBy('Rui'),
        authorAgentId: null,
      },
    ])
  })

  it('verify rework sends dependencies back to distributing with the note', () => {
    const { actions, planStatus } = stepPlan(
      [
        work1,
        work2,
        verify({
          status: 'working',
          verifierId: 'rui',
          assigneeId: 'rui',
          attempts: 1,
          outcome: 'rework',
          outcomeNote: 'O critério 2 falhou',
          currentRun: run({ role: 'verify', agentId: 'rui' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't1')?.patch).toEqual({
      reworks: 1,
      reworkNote: 'O critério 2 falhou',
      outcome: null,
      outcomeNote: null,
      attempts: 0,
      leaderId: 'iara',
      solo: false,
      status: 'distributing',
    })
    expect(updateOf(actions, 't2')?.patch).toMatchObject({
      reworks: 2,
      status: 'distributing',
    })
    expect(updateOf(actions, 'v')).toEqual({
      kind: 'update',
      taskId: 'v',
      from: 'working',
      runId: 'run-1',
      patch: {
        currentRunId: null,
        status: 'pending',
        outcome: null,
        outcomeNote: null,
        attempts: 0,
      },
    })
    expect(dispatches(actions)).toEqual([
      expect.objectContaining({
        taskId: 't1',
        role: 'distribute',
        agentId: 'iara',
        note: 'O critério 2 falhou',
      }),
      expect.objectContaining({
        taskId: 't2',
        role: 'distribute',
        agentId: 'iara',
        note: 'O critério 2 falhou',
      }),
    ])
    expect(planStatus).toBe('running')
    // Verificar primeiro (abre o grupo); as dependências entram no mesmo grupo (`join`)
    const updates = ofKind(actions, 'update')
    expect(updates.map((u) => [u.taskId, u.join])).toEqual([
      ['v', undefined],
      ['t1', true],
      ['t2', true],
    ])
    expect(
      actions.findIndex((a) => a.kind === 'update' && a.taskId === 'v'),
    ).toBe(0)
  })

  it('outside the Verificar rework, no update joins the previous group', () => {
    const { actions } = stepPlan([work1, work2, verify()], ctx())
    expect(ofKind(actions, 'update').every((u) => u.join === undefined)).toBe(
      true,
    )
  })

  it('verify rework counts toward MAX_REWORKS of each dependency', () => {
    const { actions, planStatus } = stepPlan(
      [
        work1,
        task({
          id: 't2',
          n: 2,
          status: 'done',
          leaderId: 'iara',
          reworks: MAX_REWORKS,
        }),
        verify({
          status: 'working',
          outcome: 'rework',
          outcomeNote: 'Não',
          verifierId: 'rui',
          assigneeId: 'rui',
          currentRun: run({ role: 'verify', agentId: 'rui' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 't2')?.patch).toEqual({
      status: 'failed',
      failureReason: '3 reprovas',
      reworkNote: 'Não',
    })
    expect(ofKind(actions, 'post')).toContainEqual({
      kind: 'post',
      taskId: 't2',
      type: 'system',
      text: systemPostText.failedReworks('Tela de ajuda', MAX_REWORKS + 1),
      authorAgentId: null,
    })
    expect(planStatus).toBe('failed')
  })

  it('verify rework of a solo dependency spawns a new solo subtask', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'done',
          solo: true,
          leaderId: 'solo',
          squadId: SOLO_SQUAD,
        }),
        verify({
          n: 2,
          dependsOn: [1],
          status: 'working',
          outcome: 'rework',
          outcomeNote: 'Não',
          verifierId: 'rui',
          assigneeId: 'rui',
          currentRun: run({ role: 'verify', agentId: 'rui' }),
        }),
      ],
      ctx(),
    )
    expect(ofKind(actions, 'spawnSolo')).toEqual([
      { kind: 'spawnSolo', parentId: 't1', assigneeId: 'solo' },
    ])
  })
})

describe('stepPlan · document', () => {
  const verifyDone = task({
    id: 'v',
    n: 1,
    kind: 'verify',
    status: 'done',
    squadId: null,
  })
  const doc = (over: Partial<MachineTask> = {}) =>
    task({
      id: 'd',
      n: 2,
      title: 'Documentar',
      kind: 'document',
      squadId: null,
      dependsOn: [1],
      ...over,
    })

  it('document pending with dependencies done → Capri works and dispatch document', () => {
    const { actions } = stepPlan([verifyDone, doc()], ctx())
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 'd',
        from: 'pending',
        runId: null,
        patch: { assigneeId: 'capri', status: 'working' },
      },
      {
        kind: 'dispatch',
        taskId: 'd',
        role: 'document',
        agentId: 'capri',
        resume: false,
        note: null,
      },
    ])
  })

  it('document pending waits for Verificar', () => {
    expect(
      stepPlan(
        [task({ id: 'v', kind: 'verify', status: 'working' }), doc()],
        ctx(),
      ).actions,
    ).toEqual([])
  })

  it('document working, outcome done → done and complete', () => {
    const { actions, planStatus } = stepPlan(
      [
        verifyDone,
        doc({
          status: 'working',
          assigneeId: 'capri',
          outcome: 'done',
          currentRun: run({ role: 'document', agentId: 'capri' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 'd',
        from: 'working',
        runId: 'run-1',
        patch: { currentRunId: null, status: 'done' },
      },
      { kind: 'complete' },
    ])
    expect(planStatus).toBe('completed')
  })

  it('leaf completed without outcome → failure (verify and document)', () => {
    const docRun = stepPlan(
      [
        verifyDone,
        doc({
          status: 'working',
          assigneeId: 'capri',
          currentRun: run({ role: 'document', agentId: 'capri' }),
        }),
      ],
      ctx(),
    )
    expect(dispatches(docRun.actions)).toEqual([
      expect.objectContaining({
        taskId: 'd',
        role: 'document',
        agentId: 'capri',
        resume: true,
      }),
    ])
    const verifyRun = stepPlan(
      [
        task({
          id: 'v',
          kind: 'verify',
          status: 'working',
          verifierId: 'rui',
          assigneeId: 'rui',
          attempts: 1,
          currentRun: run({ role: 'verify', agentId: 'rui' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(verifyRun.actions, 'v')?.patch).toEqual({
      currentRunId: null,
      status: 'failed',
      failureReason: NO_STEP_RESULT_REASON,
    })
  })

  it('document with a rework outcome counts as a failed attempt', () => {
    const { actions } = stepPlan(
      [
        verifyDone,
        doc({
          status: 'working',
          assigneeId: 'capri',
          outcome: 'rework',
          outcomeNote: '?',
          currentRun: run({ role: 'document', agentId: 'capri' }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 'd')?.patch).toMatchObject({
      attempts: 1,
      outcome: null,
      outcomeNote: null,
    })
  })
})

describe('stepPlan · any task', () => {
  it('any active task whose run ended with an expired approval → paused_no_approval', () => {
    const { actions, planStatus } = stepPlan(
      [
        task({ status: 'working', leaderId: 'iara' }),
        sub({
          status: 'working',
          pausedApprovalId: 'ap-1',
          currentRun: run({
            role: 'work',
            agentId: 'vex',
            status: 'cancelled',
            sessionId: 'sess-v',
          }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([
      {
        kind: 'update',
        taskId: 's1',
        from: 'working',
        runId: 'run-1',
        patch: {
          currentRunId: null,
          sessionId: 'sess-v',
          status: 'paused_no_approval',
          pendingRole: 'work',
        },
      },
      {
        kind: 'post',
        taskId: 's1',
        type: 'system',
        text: systemPostText.pausedNoApproval('Vex'),
        authorAgentId: null,
      },
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'paused_no_approval' },
      },
    ])
    expect(planStatus).toBe('paused')
  })

  it('expired approval waits for the run to end before pausing', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'distributing',
          leaderId: 'iara',
          pausedApprovalId: 'ap-1',
          currentRun: run({ status: 'running' }),
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('a task paused by its own expired approval waits for Retomar', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'paused_no_approval',
          leaderId: 'iara',
          pendingRole: 'review',
          pausedApprovalId: 'ap-1',
          currentRun: run({ role: 'review', status: 'cancelled' }),
        }),
        sub({ status: 'done' }),
      ],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('any active task whose run failed or was cancelled → failure (runner shutdown counts as an attempt)', () => {
    const { actions } = stepPlan(
      [
        task({ status: 'working', leaderId: 'iara' }),
        sub({
          status: 'working',
          currentRun: run({
            role: 'work',
            agentId: 'vex',
            status: 'cancelled',
            error: 'O runner desligou.',
          }),
        }),
      ],
      ctx(),
    )
    expect(updateOf(actions, 's1')?.patch).toEqual({
      currentRunId: null,
      attempts: 1,
      outcome: null,
      outcomeNote: null,
    })
    expect(dispatches(actions)).toEqual([
      {
        kind: 'dispatch',
        taskId: 's1',
        role: 'work',
        agentId: 'vex',
        resume: true,
        note: null,
      },
    ])
  })

  it('failed run retried once then failed with 2 tentativas', () => {
    const first = stepPlan(
      [
        task({ status: 'working', leaderId: 'iara' }),
        sub({
          status: 'working',
          currentRun: run({
            role: 'work',
            agentId: 'vex',
            status: 'failed',
            error: 'erro 1',
          }),
        }),
      ],
      ctx(),
    )
    expect(dispatches(first.actions)).toHaveLength(1)
    const second = stepPlan(
      [
        task({ status: 'working', leaderId: 'iara' }),
        sub({
          status: 'working',
          attempts: 1,
          currentRun: run({
            id: 'run-2',
            role: 'work',
            agentId: 'vex',
            status: 'failed',
            error: 'erro 2',
          }),
        }),
      ],
      ctx(),
    )
    expect(second.actions).toEqual([
      {
        kind: 'update',
        taskId: 's1',
        from: 'working',
        runId: 'run-2',
        patch: {
          currentRunId: null,
          status: 'failed',
          failureReason: 'erro 2',
        },
      },
      failedPost('Montar a tela'),
      {
        kind: 'update',
        taskId: 't1',
        from: 'working',
        runId: null,
        patch: { status: 'failed', failureReason: 'erro 2' },
      },
    ])
    expect(systemPostText.failed('Montar a tela', MAX_TASK_ATTEMPTS)).toBe(
      'Montar a tela falhou depois de 2 tentativas',
    )
    expect(second.planStatus).toBe('failed')
  })

  it('does not dispatch twice while current run is queued or running', () => {
    for (const status of ['queued', 'running'] as const) {
      const { actions } = stepPlan(
        [
          task({ status: 'working', leaderId: 'iara' }),
          sub({ status: 'working', currentRun: run({ role: 'work', status }) }),
          task({
            id: 't2',
            n: 2,
            status: 'distributing',
            leaderId: 'iara',
            currentRun: run({ id: 'r2', status }),
          }),
          task({
            id: 't3',
            n: 3,
            status: 'reviewing',
            leaderId: 'iara',
            currentRun: run({ id: 'r3', role: 'review', status }),
          }),
        ],
        ctx(),
      )
      expect(actions).toEqual([])
    }
  })

  it('an active task without a current run is not redispatched', () => {
    const { actions } = stepPlan(
      [
        task({ status: 'distributing', leaderId: 'iara' }),
        task({ id: 't2', n: 2, status: 'reviewing', leaderId: 'iara' }),
        task({
          id: 'v',
          n: 3,
          kind: 'verify',
          status: 'working',
          assigneeId: 'rui',
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('done, failed, cancelled and paused_no_approval do nothing, even with a finished run', () => {
    for (const status of [
      'done',
      'failed',
      'cancelled',
      'paused_no_approval',
    ] as const) {
      const finished = run({ role: 'work', status: 'completed', text: 'x' })
      const { actions } = stepPlan(
        [
          task({ status: 'working', leaderId: 'iara' }),
          sub({ status, pendingRole: 'work', currentRun: finished }),
          sub({
            id: 's2',
            n: 2,
            status: 'working',
            currentRun: run({ id: 'r2', status: 'running', role: 'work' }),
          }),
          task({ id: 'v', n: 2, kind: 'verify', status, currentRun: finished }),
          task({
            id: 'd',
            n: 3,
            kind: 'document',
            status,
            currentRun: finished,
          }),
        ],
        ctx(),
      )
      expect(dispatches(actions)).toEqual([])
      expect(ofKind(actions, 'update').map((a) => a.taskId)).not.toContain('s1')
      expect(ofKind(actions, 'update').map((a) => a.taskId)).not.toContain('v')
      expect(ofKind(actions, 'update').map((a) => a.taskId)).not.toContain('d')
    }
  })

  it('credit blocked turns dispatch into paused_no_credit and resumes when unblocked', () => {
    const blocked = stepPlan(
      [task()],
      ctx({ creditBlocked: (squad) => squad === SQUAD }),
    )
    expect(dispatches(blocked.actions)).toEqual([])
    expect(updateOf(blocked.actions, 't1')?.patch).toEqual({
      leaderId: 'iara',
      solo: false,
      status: 'paused_no_credit',
      pendingRole: 'distribute',
    })
    expect(ofKind(blocked.actions, 'post')).toEqual([])
    expect(blocked.planStatus).toBe('no_credit')

    const paused = task({
      status: 'paused_no_credit',
      leaderId: 'iara',
      pendingRole: 'distribute',
      reworkNote: 'nota',
    })
    expect(
      stepPlan([paused], ctx({ creditBlocked: () => true })).actions,
    ).toEqual([])
    expect(stepPlan([paused], ctx()).actions).toEqual([
      {
        kind: 'update',
        taskId: 't1',
        from: 'paused_no_credit',
        runId: null,
        patch: { status: 'distributing', pendingRole: null },
      },
      {
        kind: 'post',
        taskId: 't1',
        type: 'system',
        text: systemPostText.handoffToLeader('Iara', 'Lançamentos'),
        authorAgentId: null,
      },
      {
        kind: 'dispatch',
        taskId: 't1',
        role: 'distribute',
        agentId: 'iara',
        resume: true,
        note: 'nota',
      },
    ])
    // retry de distribuição que ficou sem crédito: a passagem já foi postada
    expect(
      ofKind(stepPlan([{ ...paused, attempts: 1 }], ctx()).actions, 'post'),
    ).toEqual([])
    // tarefa sem squad (apagado) volta sem post de passagem
    expect(
      ofKind(stepPlan([{ ...paused, squadId: null }], ctx()).actions, 'post'),
    ).toEqual([])
  })

  it('paused_no_credit goes back to the status of its pending role', () => {
    const cases = [
      [
        task({
          id: 'tr',
          n: 2,
          status: 'paused_no_credit',
          leaderId: 'iara',
          pendingRole: 'review',
        }),
        'reviewing',
        'iara',
      ],
      [
        sub({ status: 'paused_no_credit', pendingRole: 'work' }),
        'working',
        'vex',
      ],
      [
        task({
          id: 'v',
          kind: 'verify',
          status: 'paused_no_credit',
          assigneeId: 'rui',
          pendingRole: 'verify',
        }),
        'working',
        'rui',
      ],
      [
        task({
          id: 'd',
          kind: 'document',
          status: 'paused_no_credit',
          assigneeId: 'capri',
          pendingRole: 'document',
        }),
        'working',
        'capri',
      ],
    ] as const
    for (const [paused, status, agentId] of cases) {
      const { actions } = stepPlan(
        [task({ n: 9, status: 'working' }), paused],
        ctx(),
      )
      expect(updateOf(actions, paused.id)?.patch).toEqual({
        status,
        pendingRole: null,
      })
      expect(dispatches(actions)).toEqual([
        expect.objectContaining({ taskId: paused.id, agentId, resume: true }),
      ])
    }
  })

  it('paused_no_credit without an agent for its role stays paused', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'paused_no_credit',
          pendingRole: 'review',
          leaderId: null,
        }),
      ],
      ctx(),
    )
    expect(actions).toEqual([])
  })

  it('credit check uses the squad of the agent (Capri and unknown agents have none)', () => {
    const seen: (string | null)[] = []
    stepPlan(
      [
        task({ id: 'v', n: 1, kind: 'verify', status: 'done', squadId: null }),
        task({
          id: 'd',
          n: 2,
          kind: 'document',
          squadId: null,
          dependsOn: [1],
        }),
        task({ id: 't3', n: 3, squadId: 'squad-x' }),
      ],
      ctx({
        leaderOf: new Map([['squad-x', 'stranger']]),
        creditBlocked: (squad) => {
          seen.push(squad)
          return false
        },
      }),
    )
    expect(seen.length).toBeGreaterThan(0)
    expect(new Set(seen)).toEqual(new Set([null]))
  })

  it('a retry blocked by credit pauses with the pending role', () => {
    const { actions } = stepPlan(
      [
        task({ status: 'working', leaderId: 'iara' }),
        sub({
          status: 'working',
          currentRun: run({ role: 'work', agentId: 'vex', status: 'failed' }),
        }),
      ],
      ctx({ creditBlocked: () => true }),
    )
    expect(updateOf(actions, 's1')?.patch).toEqual({
      currentRunId: null,
      attempts: 1,
      outcome: null,
      outcomeNote: null,
      status: 'paused_no_credit',
      pendingRole: 'work',
    })
    expect(dispatches(actions)).toEqual([])
  })

  it('independent branch keeps dispatching while another task is paused', () => {
    const { actions, planStatus } = stepPlan(
      [
        task({
          status: 'paused_no_approval',
          leaderId: 'iara',
          pendingRole: 'distribute',
          pausedApprovalId: 'ap',
        }),
        task({ id: 't2', n: 2, title: 'Outra' }),
        task({ id: 't3', n: 3, title: 'Depende', dependsOn: [1] }),
      ],
      ctx(),
    )
    expect(dispatches(actions)).toEqual([
      expect.objectContaining({ taskId: 't2', role: 'distribute' }),
    ])
    expect(ofKind(actions, 'update').map((a) => a.taskId)).toEqual(['t2'])
    expect(planStatus).toBe('paused')
  })

  it('a dependency finishing in this step lets the dependent start in the same step', () => {
    const { actions } = stepPlan(
      [
        task({
          status: 'reviewing',
          leaderId: 'iara',
          outcome: 'done',
          currentRun: run({ role: 'review' }),
        }),
        task({ id: 't2', n: 2, dependsOn: [1] }),
      ],
      ctx(),
    )
    expect(dispatches(actions).map((d) => d.taskId)).toEqual(['t2'])
  })

  it('plan status priority failed > paused > no_credit > running', () => {
    const top = (
      id: string,
      n: number,
      status: MachineTask['status'],
      kind: MachineTask['kind'] = 'work',
    ) => task({ id, n, status, kind, pendingRole: 'work' })
    const status = (tasks: MachineTask[]) =>
      stepPlan(tasks, ctx({ creditBlocked: () => true })).planStatus
    expect(
      status([
        top('a', 1, 'failed'),
        top('b', 2, 'paused_no_approval'),
        top('c', 3, 'paused_no_credit'),
      ]),
    ).toBe('failed')
    expect(
      status([
        top('b', 2, 'paused_no_approval'),
        top('c', 3, 'paused_no_credit'),
      ]),
    ).toBe('paused')
    expect(status([top('c', 3, 'paused_no_credit'), top('d', 4, 'done')])).toBe(
      'no_credit',
    )
    expect(status([top('d', 4, 'done'), top('e', 5, 'working')])).toBe(
      'running',
    )
    expect(
      status([top('a', 1, 'failed'), top('f', 6, 'done', 'document')]),
    ).toBe('completed')
    // subtarefas não contam direto: só pela mãe
    expect(
      status([
        top('t1', 1, 'working'),
        sub({
          status: 'working',
          currentRun: run({ role: 'work', status: 'running' }),
        }),
        sub({ id: 's9', n: 2, parentId: 'x', status: 'failed' }),
      ]),
    ).toBe('running')
  })

  it('is pure: same input, same output, and the input is not mutated', () => {
    const tasks = [
      task({ status: 'working', leaderId: 'iara' }),
      sub({
        status: 'working',
        currentRun: run({ role: 'work', agentId: 'vex' }),
      }),
    ]
    const before = structuredClone(tasks)
    const a = stepPlan(tasks, ctx())
    const b = stepPlan(tasks, ctx())
    expect(a).toEqual(b)
    expect(tasks).toEqual(before)
  })

  it('order of the input does not matter (children before mothers, top tasks by n)', () => {
    const tasks = [
      task({ id: 't2', n: 2, dependsOn: [1] }),
      sub({ id: 's2', n: 2, status: 'done' }),
      task({ status: 'working', leaderId: 'iara' }),
      sub({
        status: 'working',
        currentRun: run({ role: 'work', agentId: 'vex' }),
      }),
    ]
    expect(stepPlan(tasks, ctx())).toEqual(
      stepPlan([...tasks].reverse(), ctx()),
    )
    expect(
      dispatches(stepPlan(tasks, ctx()).actions).map((d) => d.taskId),
    ).toEqual(['t1'])
  })
})
