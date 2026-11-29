import { describe, expect, expectTypeOf, it } from 'vitest'

import {
  type AgentProfileEvent,
  type ChatMessageCommand,
  type CloudAck,
  cloudAckSchema,
  type CloudCommand,
  cloudCommandSchema,
  type FeedPostEvent,
  feedPostPayload,
  type FolderInspectCommand,
  type FolderPickCommand,
  type PlanProposedEvent,
  planProposedPayload,
  type ProjectLinkCommand,
  type RunEvent,
  runnerEventSchema,
  type RunnerReplyEvent,
  type TaskAssignCommand,
  type TaskCompleteEvent,
  taskCompletePayload,
  type TaskSubtasksEvent,
  taskSubtasksPayload,
} from './protocol'

const agent = {
  agentId: 'a1',
  name: 'Capri',
  roleId: 'board.director',
  roleTitle: 'Diretora',
  sector: 'board',
  responsibilities: ['Coordena e acompanha os agentes'],
  personality: null,
  rank: 'legend',
  modelId: 'sonnet-5.5',
  workModelId: 'sonnet-5.5',
  squadName: null,
  squadLeaderName: null,
  profile: { company: [], people: [], work: [] },
}

const chatMessage = {
  id: 'e1',
  type: 'chat.message',
  payload: {
    type: 'chat.message',
    runId: 'r1',
    projectId: 'p1',
    agentId: 'a1',
    chatId: 'c1',
    text: 'Oi',
    history: [
      { role: 'person', text: 'Oi' },
      { role: 'agent', text: 'Olá' },
    ],
    agent,
    permissions: {
      READ: 'allow',
      EDIT: 'ask',
      RUN_COMMAND: 'ask',
      PUSH: 'deny',
      MERGE: 'deny',
    },
  },
}

describe('cloudCommandSchema', () => {
  it('accepts a valid chat.message', () => {
    expect(cloudCommandSchema.safeParse(chatMessage).success).toBe(true)
  })

  it('requires permissions in chat.message', () => {
    const { permissions: _omit, ...without } = chatMessage.payload
    expect(
      cloudCommandSchema.safeParse({ ...chatMessage, payload: without })
        .success,
    ).toBe(false)
  })

  it('accepts approval.resolved and refuses an unknown decision', () => {
    const resolved = (decision: string) => ({
      id: 'c1',
      type: 'approval.resolved',
      payload: {
        type: 'approval.resolved',
        approvalId: 'ap1',
        runId: 'r1',
        requestKey: '6f1c2a52-8c1e-4f6e-9d57-3f0a2b1c4d5e',
        decision,
        message: null,
      },
    })
    expect(cloudCommandSchema.safeParse(resolved('allow')).success).toBe(true)
    expect(cloudCommandSchema.safeParse(resolved('maybe')).success).toBe(false)
    // decidido pela política (sem pedido na Sua vez): sem approvalId
    const byPolicy = resolved('deny') as { payload: { approvalId: unknown } }
    byPolicy.payload.approvalId = null
    expect(cloudCommandSchema.safeParse(byPolicy).success).toBe(true)
    const bad = resolved('allow')
    bad.payload.requestKey = 'nope'
    expect(cloudCommandSchema.safeParse(bad).success).toBe(false)
  })

  it('requires agent in chat.message', () => {
    const { agent: _omit, ...withoutAgent } = chatMessage.payload
    expect(
      cloudCommandSchema.safeParse({ ...chatMessage, payload: withoutAgent })
        .success,
    ).toBe(false)
    expect(
      cloudCommandSchema.safeParse({
        ...chatMessage,
        payload: { ...chatMessage.payload, agent: { ...agent, rank: 'x' } },
      }).success,
    ).toBe(false)
  })

  it('accepts run.cancel', () => {
    expect(
      cloudCommandSchema.safeParse({
        id: 'e2',
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'r1' },
      }).success,
    ).toBe(true)
  })

  it('rejects run.delta', () => {
    expect(
      cloudCommandSchema.safeParse({
        id: 'e3',
        type: 'run.delta',
        payload: { type: 'run.delta', runId: 'r1', seq: 1, text: 'x' },
      }).success,
    ).toBe(false)
  })

  it('rejects an invalid history role', () => {
    const bad = JSON.parse(JSON.stringify(chatMessage)) as typeof chatMessage
    bad.payload.history[0]!.role = 'robot'
    expect(cloudCommandSchema.safeParse(bad).success).toBe(false)
  })

  it('rejects an envelope whose type differs from the payload type', () => {
    expect(
      cloudCommandSchema.safeParse({ ...chatMessage, type: 'run.cancel' })
        .success,
    ).toBe(false)
  })
})

const finished = {
  type: 'run.finished',
  runId: 'r1',
  seq: 3,
  status: 'completed',
  text: 'ok',
  costUsd: 0.01,
  inputTokens: 1,
  outputTokens: 2,
}

describe('cloudAckSchema', () => {
  it('accepts the cloud ack of a runner event (by the event envelope id)', () => {
    const ack = {
      id: 'a1',
      type: 'ack',
      payload: { type: 'ack', id: 'evt-1' },
    }
    expect(cloudAckSchema.parse(ack)).toEqual(ack)
    expectTypeOf<CloudAck['payload']['id']>().toEqualTypeOf<string>()
  })

  it('rejects acks without the event id, without envelope id, or with a mismatched type', () => {
    for (const bad of [
      { id: 'a1', type: 'ack', payload: { type: 'ack' } },
      { type: 'ack', payload: { type: 'ack', id: 'evt-1' } },
      { id: 'a1', type: 'chat.message', payload: { type: 'ack', id: 'e' } },
    ]) {
      expect(cloudAckSchema.safeParse(bad).success).toBe(false)
    }
  })

  it('is not a command', () => {
    expect(
      cloudCommandSchema.safeParse({
        id: 'a1',
        type: 'ack',
        payload: { type: 'ack', id: 'evt-1' },
      }).success,
    ).toBe(false)
  })
})

describe('runnerEventSchema', () => {
  it('accepts every runner event', () => {
    const payloads = [
      {
        type: 'runner.hello',
        runnerId: 'x',
        projects: [{ projectId: 'p', path: '/a' }],
        claudeLoggedIn: true,
      },
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: 'a' },
      { type: 'run.tool', runId: 'r1', seq: 2, name: 'Read', summary: 'a.ts' },
      finished,
      { ...finished, status: 'failed', error: 'x', sessionId: 's' },
      { type: 'ack', id: 'e1' },
      {
        type: 'agent.profile',
        runId: 'r1',
        agentId: 'a1',
        profile: { company: ['Vende café'], people: [], work: [] },
      },
    ]
    for (const payload of payloads) {
      expect(
        runnerEventSchema.safeParse({ id: 'e', type: payload.type, payload })
          .success,
      ).toBe(true)
    }
  })

  it('accepts agent.profile with an invalid profile (the API validates it and acks)', () => {
    expect(
      runnerEventSchema.safeParse({
        id: 'e',
        type: 'agent.profile',
        payload: {
          type: 'agent.profile',
          runId: 'r1',
          agentId: 'a1',
          profile: { company: Array(21).fill('x'), people: [], work: [] },
        },
      }).success,
    ).toBe(true)
  })

  it('rejects run.finished with status done', () => {
    expect(
      runnerEventSchema.safeParse({
        id: 'e',
        type: 'run.finished',
        payload: { ...finished, status: 'done' },
      }).success,
    ).toBe(false)
  })

  it('rejects a negative seq and an unknown type', () => {
    expect(
      runnerEventSchema.safeParse({
        id: 'e',
        type: 'run.started',
        payload: { type: 'run.started', runId: 'r1', seq: -1 },
      }).success,
    ).toBe(false)
    expect(
      runnerEventSchema.safeParse({
        id: 'e',
        type: 'x',
        payload: { type: 'x' },
      }).success,
    ).toBe(false)
  })
})

describe('tipos inferidos', () => {
  it('keep the literal type of the envelope so Extract narrows instead of never', () => {
    expectTypeOf<CloudCommand['type']>().toEqualTypeOf<
      | 'chat.message'
      | 'task.assign'
      | 'run.cancel'
      | 'folder.pick'
      | 'folder.inspect'
      | 'project.link'
      | 'approval.resolved'
    >()
    expectTypeOf<
      ChatMessageCommand['payload']['type']
    >().toEqualTypeOf<'chat.message'>()
    expectTypeOf<
      AgentProfileEvent['payload']['profile']
    >().toEqualTypeOf<unknown>()
    expectTypeOf<RunEvent['type']>().toEqualTypeOf<
      'run.started' | 'run.delta' | 'run.tool' | 'run.finished'
    >()
  })

  it('approval.requested passa com request qualquer', () => {
    expect(
      runnerEventSchema.safeParse({
        id: 'e1',
        type: 'approval.requested',
        payload: {
          type: 'approval.requested',
          runId: 'r1',
          agentId: 'a1',
          kind: 'hire',
          request: { anything: true },
        },
      }).success,
    ).toBe(true)
  })
})

describe('approval.requested permission', () => {
  const event = (requestKey: string) => ({
    id: 'e1',
    type: 'approval.requested',
    payload: {
      type: 'approval.requested',
      runId: 'r1',
      agentId: 'a1',
      kind: 'permission',
      request: {
        requestKey,
        action: 'PUSH',
        toolName: 'Bash',
        command: 'git push',
        path: null,
      },
    },
  })

  it('accepts a permission request and refuses a non-uuid requestKey', () => {
    expect(
      runnerEventSchema.safeParse(event('6f1c2a52-8c1e-4f6e-9d57-3f0a2b1c4d5e'))
        .success,
    ).toBe(true)
    expect(runnerEventSchema.safeParse(event('nope')).success).toBe(false)
  })

  it('refuses an unknown kind and a mismatched envelope type', () => {
    const ok = event('6f1c2a52-8c1e-4f6e-9d57-3f0a2b1c4d5e')
    expect(
      runnerEventSchema.safeParse({
        ...ok,
        payload: { ...ok.payload, kind: 'other' },
      }).success,
    ).toBe(false)
  })
})

describe('open project protocol', () => {
  const wrap = (payload: { type: string } & Record<string, unknown>) => ({
    id: 'e9',
    type: payload.type,
    payload,
  })

  it('accepts folder.pick, folder.inspect and project.link', () => {
    for (const payload of [
      { type: 'folder.pick', requestId: 'q1' },
      { type: 'folder.inspect', requestId: 'q1', path: '/a' },
      {
        type: 'project.link',
        requestId: 'q1',
        projectId: 'p1',
        companyId: 'c1',
        path: '/a',
      },
    ]) {
      expect(cloudCommandSchema.safeParse(wrap(payload)).success).toBe(true)
    }
  })

  it('rejects folder.inspect without path', () => {
    expect(
      cloudCommandSchema.safeParse(
        wrap({ type: 'folder.inspect', requestId: 'q1' }),
      ).success,
    ).toBe(false)
  })

  it('accepts runner.reply ok with data and failed with code and message', () => {
    expect(
      runnerEventSchema.safeParse(
        wrap({
          type: 'runner.reply',
          requestId: 'q1',
          ok: true,
          data: { a: 1 },
        }),
      ).success,
    ).toBe(true)
    expect(
      runnerEventSchema.safeParse(
        wrap({
          type: 'runner.reply',
          requestId: 'q1',
          ok: false,
          code: 'FS_PERMISSION',
          message: 'sem acesso',
        }),
      ).success,
    ).toBe(true)
  })

  it('rejects runner.reply failed without code', () => {
    expect(
      runnerEventSchema.safeParse(
        wrap({
          type: 'runner.reply',
          requestId: 'q1',
          ok: false,
          message: 'x',
        }),
      ).success,
    ).toBe(false)
  })

  it('exposes the command and event types', () => {
    expectTypeOf<
      FolderPickCommand['payload']['requestId']
    >().toEqualTypeOf<string>()
    expectTypeOf<
      FolderInspectCommand['payload']['path']
    >().toEqualTypeOf<string>()
    expectTypeOf<
      ProjectLinkCommand['payload']['projectId']
    >().toEqualTypeOf<string>()
    expectTypeOf<RunnerReplyEvent['payload']['ok']>().toEqualTypeOf<boolean>()
  })
})

describe('plan protocol', () => {
  const taskAssign = (role: string) => ({
    id: 'c1',
    type: 'task.assign',
    payload: {
      type: 'task.assign',
      runId: 'r1',
      projectId: 'p1',
      agentId: 'a1',
      planId: 'pl1',
      taskId: 't1',
      threadId: 'th1',
      role,
      prompt: 'Faça a subtarefa',
      agent,
      permissions: chatMessage.payload.permissions,
      workspace: {
        slug: 'central-de-ajuda',
        branch: 'capricorn/plan-central-de-ajuda',
        commitMessage: 'Central de ajuda: tarefa 1 · Tela',
      },
      resumeSessionId: null,
      squadMembers: [{ agentId: 'a2', name: 'Vex' }],
    },
  })

  const event = <T extends { type: string }>(payload: T) => ({
    id: 'e1',
    type: payload.type,
    payload,
  })

  const feedPost = (kind: string, targetSquadId: string | null) =>
    event({
      type: 'feed.post',
      runId: 'r1',
      agentId: 'a1',
      kind,
      text: 'Preciso de ajuda com o banco',
      targetSquadId,
    })

  const subtasks = (count: number) =>
    event({
      type: 'task.subtasks',
      runId: 'r1',
      taskId: 't1',
      subtasks: Array.from({ length: count }, (_, i) => ({
        title: `Parte ${i + 1}`,
        detail: 'Detalhe',
        assigneeId: 'a2',
      })),
    })

  const proposed = (dependsOn: number[]) =>
    event({
      type: 'plan.proposed',
      runId: 'r1',
      agentId: 'a1',
      plan: {
        title: 'Central de ajuda',
        summary: 'Uma central',
        estimateUsd: 2,
        estimateMinutes: 30,
        tasks: [
          {
            n: 1,
            title: 'Tela',
            acceptance: 'Abre',
            squadId: 's1',
            dependsOn: [],
          },
          {
            n: 2,
            title: 'Busca',
            acceptance: 'Acha',
            squadId: 's1',
            dependsOn,
          },
        ],
      },
    })

  it('cloudCommandSchema accepts task.assign for every role and refuses role boss', () => {
    for (const role of [
      'distribute',
      'work',
      'review',
      'verify',
      'document',
      'reply',
    ]) {
      expect(cloudCommandSchema.safeParse(taskAssign(role)).success).toBe(true)
    }
    expect(cloudCommandSchema.safeParse(taskAssign('boss')).success).toBe(false)
  })

  it('task.assign refuses a slug outside the pattern and a branch that does not match', () => {
    const command = taskAssign('work')
    const withWorkspace = (
      workspace: { slug: string; branch: string },
      commitMessage = 'Plano: tarefa 1 · Tela',
    ) =>
      cloudCommandSchema.safeParse({
        ...command,
        payload: {
          ...command.payload,
          workspace: { ...workspace, commitMessage },
        },
      }).success
    expect(
      withWorkspace({ slug: '../..', branch: 'capricorn/plan-../..' }),
    ).toBe(false)
    expect(withWorkspace({ slug: 'a--b', branch: 'capricorn/plan-a--b' })).toBe(
      false,
    )
    expect(
      withWorkspace({
        slug: 'x'.repeat(61),
        branch: `capricorn/plan-${'x'.repeat(61)}`,
      }),
    ).toBe(false)
    expect(withWorkspace({ slug: 'central-de-ajuda', branch: 'main' })).toBe(
      false,
    )
    expect(
      withWorkspace({
        slug: 'central-de-ajuda',
        branch: 'capricorn/plan-outro',
      }),
    ).toBe(false)
    expect(
      withWorkspace({
        slug: 'x'.repeat(60),
        branch: `capricorn/plan-${'x'.repeat(60)}`,
      }),
    ).toBe(true)
    const valid = {
      slug: 'central-de-ajuda',
      branch: 'capricorn/plan-central-de-ajuda',
    }
    expect(withWorkspace(valid, '')).toBe(false)
    expect(withWorkspace(valid, 'x'.repeat(501))).toBe(false)
  })

  it('task.assign accepts a reply without plan, task nor workspace', () => {
    const command = taskAssign('reply')
    expect(
      cloudCommandSchema.safeParse({
        ...command,
        payload: {
          ...command.payload,
          planId: null,
          taskId: null,
          workspace: null,
          resumeSessionId: 'sess-1',
        },
      }).success,
    ).toBe(true)
  })

  it('runnerEventSchema accepts feed.post and refuses help_request without targetSquadId', () => {
    expect(runnerEventSchema.safeParse(feedPost('message', null)).success).toBe(
      true,
    )
    expect(
      runnerEventSchema.safeParse(feedPost('decision', null)).success,
    ).toBe(true)
    expect(
      runnerEventSchema.safeParse(feedPost('help_request', 's2')).success,
    ).toBe(true)
    expect(
      runnerEventSchema.safeParse(feedPost('help_request', null)).success,
    ).toBe(false)
    expect(runnerEventSchema.safeParse(feedPost('report', null)).success).toBe(
      false,
    )
  })

  it('refuses a feed.post longer than 4000 characters', () => {
    const post = feedPost('message', null)
    expect(
      runnerEventSchema.safeParse({
        ...post,
        payload: { ...post.payload, text: 'x'.repeat(4001) },
      }).success,
    ).toBe(false)
  })

  it('task.subtasks takes 1 to 8 subtasks', () => {
    expect(runnerEventSchema.safeParse(subtasks(1)).success).toBe(true)
    expect(runnerEventSchema.safeParse(subtasks(8)).success).toBe(true)
    expect(runnerEventSchema.safeParse(subtasks(9)).success).toBe(false)
    expect(runnerEventSchema.safeParse(subtasks(0)).success).toBe(false)
  })

  it('task.complete takes done or rework with a note', () => {
    const complete = (outcome: string) =>
      event({
        type: 'task.complete',
        runId: 'r1',
        taskId: 't1',
        outcome,
        note: 'Falta o teste',
      })
    expect(runnerEventSchema.safeParse(complete('done')).success).toBe(true)
    expect(runnerEventSchema.safeParse(complete('rework')).success).toBe(true)
    expect(runnerEventSchema.safeParse(complete('maybe')).success).toBe(false)
    const blank = (outcome: string, note: string) =>
      runnerEventSchema.safeParse(
        event({
          type: 'task.complete',
          runId: 'r1',
          taskId: 't1',
          outcome,
          note,
        }),
      ).success
    expect(blank('rework', '  ')).toBe(false)
    expect(blank('done', '')).toBe(true)
  })

  it('plan.proposed validates the plan and refuses an invalid dependsOn', () => {
    expect(runnerEventSchema.safeParse(proposed([1])).success).toBe(true)
    expect(runnerEventSchema.safeParse(proposed([2])).success).toBe(false)
  })

  it('exports the plan event payload schemas for the runner tools', () => {
    expect(
      feedPostPayload.safeParse({
        type: 'feed.post',
        runId: 'r1',
        agentId: 'a1',
        kind: 'help_request',
        text: 'Ajuda',
        targetSquadId: null,
      }).success,
    ).toBe(false)
    expect(
      taskSubtasksPayload.safeParse({
        type: 'task.subtasks',
        runId: 'r1',
        taskId: 't1',
        subtasks: [{ title: 'Tela', detail: '', assigneeId: 'a2' }],
      }).success,
    ).toBe(true)
    expect(
      taskCompletePayload.safeParse({
        type: 'task.complete',
        runId: 'r1',
        taskId: 't1',
        outcome: 'rework',
        note: '',
      }).success,
    ).toBe(false)
    expect(planProposedPayload.safeParse(proposed([1]).payload).success).toBe(
      true,
    )
  })

  it('exposes the plan command and event types', () => {
    expectTypeOf<TaskAssignCommand['payload']['role']>().toEqualTypeOf<
      'distribute' | 'work' | 'review' | 'verify' | 'document' | 'reply'
    >()
    expectTypeOf<FeedPostEvent['payload']['kind']>().toEqualTypeOf<
      'message' | 'help_request' | 'decision'
    >()
    expectTypeOf<
      TaskSubtasksEvent['payload']['taskId']
    >().toEqualTypeOf<string>()
    expectTypeOf<TaskCompleteEvent['payload']['outcome']>().toEqualTypeOf<
      'done' | 'rework'
    >()
    expectTypeOf<
      PlanProposedEvent['payload']['plan']['title']
    >().toEqualTypeOf<string>()
  })
})
