import { describe, expect, it } from 'vitest'

import {
  type AgentPermissions,
  type ChatMessageCommand,
  NO_GIT_MESSAGE,
  TASK_ROLE_TOOLS,
  type TaskAssignCommand,
} from '@capricorn/agents'

import type { RunnerConfig } from '../../domain/runner-config.js'
import { CAPRI_BRIEF } from '../../testing/agent-brief.js'
import type {
  AgentBrainPort,
  AgentReplyInput,
  BrainChunk,
} from '../ports/outbound/agent-brain.port.js'
import type { OutboxEventPayload } from '../ports/outbound/cloud-link.port.js'
import type {
  PermissionServerPort,
  PermissionServerRun,
} from '../ports/outbound/permission-server.port.js'
import {
  type WorkspaceCommit,
  WorkspaceError,
  type WorkspaceInput,
  type WorkspacePort,
} from '../ports/outbound/workspace.port.js'
import { REPLY_FAILED } from '../run-execution.js'
import { RunRegistry } from '../run-registry.js'
import { HandleChatMessage } from './handle-chat-message.use-case.js'
import { HandleTaskAssign } from './handle-task-assign.use-case.js'

const config: RunnerConfig = {
  apiUrl: 'http://localhost:3333',
  runnerId: 'runner-1',
  projects: [{ projectId: 'p1', companyId: 'c1', path: '/home/ana/projeto' }],
}

const PERMISSIONS: AgentPermissions = {
  READ: 'allow',
  EDIT: 'allow',
  RUN_COMMAND: 'ask',
  PUSH: 'ask',
  MERGE: 'deny',
}

const WORKTREE = '/home/ana/.capricorn/worktrees/p1/login-novo'

const SQUAD = [
  { agentId: 'a2', name: 'Iara' },
  { agentId: 'a3', name: 'Vex' },
]

const assign = (
  runId: string,
  overrides: Partial<TaskAssignCommand['payload']> = {},
): TaskAssignCommand => ({
  id: `cmd-${runId}`,
  type: 'task.assign',
  payload: {
    type: 'task.assign',
    runId,
    projectId: 'p1',
    agentId: 'agent-1',
    planId: 'plan-1',
    taskId: 'task-1',
    threadId: 'thread-1',
    role: 'distribute',
    prompt: 'Divida a tarefa 1',
    agent: { ...CAPRI_BRIEF, agentId: 'agent-1' },
    permissions: PERMISSIONS,
    workspace: {
      slug: 'login-novo',
      branch: 'capricorn/plan-login-novo',
      commitMessage: 'Login novo: tarefa 1 · Tela',
    },
    resumeSessionId: 'sess-0',
    squadMembers: SQUAD,
    ...overrides,
  },
})

const chat = (runId: string): ChatMessageCommand => ({
  id: `cmd-${runId}`,
  type: 'chat.message',
  payload: {
    type: 'chat.message',
    runId,
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: 'chat-1',
    text: runId,
    history: [],
    agent: { ...CAPRI_BRIEF, agentId: 'agent-1' },
    permissions: PERMISSIONS,
  },
})

const done = (
  overrides: Partial<Extract<BrainChunk, { kind: 'done' }>> = {},
): BrainChunk => ({
  kind: 'done',
  text: 'Pronto.',
  costUsd: 0.02,
  inputTokens: 20,
  outputTokens: 8,
  ...overrides,
})

const gate = () => {
  let open!: () => void
  const promise = new Promise<void>((resolve) => (open = resolve))
  return { promise, open }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

type Script = (input: AgentReplyInput) => AsyncIterable<BrainChunk>

const setup = (
  options: {
    script?: Script
    ensure?: (input: WorkspaceInput) => Promise<string>
    commit?: (input: WorkspaceCommit) => Promise<boolean>
  } = {},
) => {
  const commits: WorkspaceCommit[] = []
  const warnings: string[] = []
  const events: OutboxEventPayload[] = []
  const inputs: AgentReplyInput[] = []
  const ensured: WorkspaceInput[] = []
  const opened: PermissionServerRun[] = []
  let closed = 0
  const script: Script =
    options.script ??
    async function* (input) {
      yield { kind: 'text', text: `cwd ${input.cwd}` }
      yield done({ sessionId: 'sess-1' })
    }
  const brain: AgentBrainPort = {
    reply: (input) => {
      inputs.push(input)
      return script(input)
    },
  }
  const workspace: WorkspacePort = {
    ensure: (input) => {
      ensured.push(input)
      return options.ensure ? options.ensure(input) : Promise.resolve(WORKTREE)
    },
    commit: (input) => {
      commits.push(input)
      return options.commit ? options.commit(input) : Promise.resolve(true)
    },
  }
  const permissionServer: PermissionServerPort = {
    open: (run) => {
      opened.push(run)
      return Promise.resolve({
        mcpConfig: '{}',
        toolName: 'mcp__perm',
        close: () => {
          closed++
          return Promise.resolve()
        },
      })
    },
    stop: () => Promise.resolve(),
  }
  const runs = new RunRegistry()
  const deps = {
    brain,
    claudeAuth: { isLoggedIn: () => Promise.resolve(true) },
    config: {
      load: () => Promise.resolve(config),
      save: () => Promise.resolve(),
    },
    link: { send: (event: OutboxEventPayload) => events.push(event) },
    runs,
    permissionServer,
  }
  const handle = new HandleTaskAssign({
    ...deps,
    workspace,
    warn: (message) => warnings.push(message),
  })
  const chatHandle = new HandleChatMessage(deps)
  return {
    handle,
    chatHandle,
    runs,
    events,
    inputs,
    ensured,
    opened,
    commits,
    warnings,
    closed: () => closed,
  }
}

describe('HandleTaskAssign', () => {
  it('task.assign runs in the plan worktree', async () => {
    const { handle, events, inputs, ensured, opened, closed } = setup()

    await handle.execute(assign('r1'))

    expect(ensured).toEqual([
      {
        projectPath: '/home/ana/projeto',
        projectId: 'p1',
        slug: 'login-novo',
        branch: 'capricorn/plan-login-novo',
      },
    ])
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toMatchObject({
      agentId: 'agent-1',
      brief: { ...CAPRI_BRIEF, agentId: 'agent-1' },
      cwd: WORKTREE,
      // a pasta do usuário vai junto: as regras do `.env` valem lá pelo caminho absoluto
      projectPath: '/home/ana/projeto',
      text: 'Divida a tarefa 1',
      history: [],
      tools: TASK_ROLE_TOOLS.distribute,
      squadMembers: SQUAD,
      squads: [],
      resumeSessionId: 'sess-0',
      permission: {
        session: { mcpConfig: '{}', toolName: 'mcp__perm' },
        levels: PERMISSIONS,
      },
    })
    // permissões e regras do `.env` valem na worktree como no chat: a sessão abre com o cwd dela
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({
      runId: 'r1',
      agentId: 'agent-1',
      cwd: WORKTREE,
      permissions: PERMISSIONS,
    })
    expect(closed()).toBe(1)
    expect(events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: `cwd ${WORKTREE}` },
      {
        type: 'run.finished',
        runId: 'r1',
        seq: 2,
        status: 'completed',
        text: 'Pronto.',
        sessionId: 'sess-1',
        costUsd: 0.02,
        inputTokens: 20,
        outputTokens: 8,
      },
    ])
  })

  it('reply run without workspace uses the project folder', async () => {
    const { handle, inputs, ensured } = setup()

    await handle.execute(
      assign('r1', {
        role: 'reply',
        planId: null,
        taskId: null,
        workspace: null,
        resumeSessionId: null,
        squadMembers: [],
      }),
    )

    expect(ensured).toEqual([])
    expect(inputs[0]).toMatchObject({
      cwd: '/home/ana/projeto',
      projectPath: '/home/ana/projeto',
      tools: [],
      squadMembers: [],
      resumeSessionId: null,
    })
  })

  it('a completed plan run commits the worktree on the plan branch before run.finished', async () => {
    const order: string[] = []
    const { handle, events, commits, warnings } = setup({
      commit: () => {
        order.push(`commit after ${events.at(-1)!.type}`)
        return Promise.resolve(true)
      },
    })

    await handle.execute(assign('r1', { role: 'work' }))

    expect(commits).toEqual([
      {
        path: WORKTREE,
        message: 'Login novo: tarefa 1 · Tela',
        agentName: CAPRI_BRIEF.name,
      },
    ])
    expect(order).toEqual(['commit after run.delta'])
    expect(events.at(-1)).toMatchObject({ status: 'completed' })
    expect(warnings).toEqual([])
  })

  it('no commit when the run fails, is cancelled or has no plan worktree', async () => {
    const failed = setup({
      script: async function* () {
        yield done({ error: 'Falhou' })
      },
    })
    await failed.handle.execute(assign('r1'))
    expect(failed.commits).toEqual([])
    expect(failed.events.at(-1)).toMatchObject({ status: 'failed' })

    const noPlan = setup()
    await noPlan.handle.execute(
      assign('r2', {
        role: 'reply',
        planId: null,
        taskId: null,
        workspace: null,
      }),
    )
    expect(noPlan.commits).toEqual([])

    const g = gate()
    const aborted = setup({
      script: async function* (input) {
        g.open()
        await new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve(), {
            once: true,
          }),
        )
        yield done()
      },
    })
    const cancelled = aborted.handle.execute(assign('r3'))
    await g.promise
    aborted.runs.cancel('r3')
    await cancelled
    expect(aborted.commits).toEqual([])
    expect(aborted.events.at(-1)).toMatchObject({ status: 'cancelled' })
  })

  it('a commit that fails only warns: the run stays completed', async () => {
    const { handle, events, warnings } = setup({
      commit: () => Promise.reject(new Error('index.lock')),
    })
    await handle.execute(assign('r1'))
    expect(events.at(-1)).toMatchObject({ status: 'completed' })
    expect(warnings).toEqual([
      'Não deu para fazer o commit da execução r1 na branch do plano: index.lock',
    ])

    const odd = setup({ commit: () => Promise.reject('sem Error') })
    await odd.handle.execute(assign('r2'))
    expect(odd.warnings).toEqual([
      'Não deu para fazer o commit da execução r2 na branch do plano: sem Error',
    ])
  })

  it('subtasks and completion events go out before run.finished with the command taskId', async () => {
    const profile = { company: [], people: [], work: ['Cuida do login'] }
    const subtasks = [
      { title: 'Tela', detail: 'Fazer a tela', assigneeId: 'a2' },
    ]
    const script: Script = async function* () {
      yield { kind: 'text', text: 'Dividindo.' }
      yield {
        kind: 'feed',
        post: { kind: 'decision', text: 'Vamos de OAuth', targetSquadId: null },
      }
      yield { kind: 'subtasks', subtasks }
      yield { kind: 'profile', profile }
      yield { kind: 'completion', outcome: 'rework', note: 'Falta teste' }
      yield done()
    }
    // o líder (distribute) tem assign_subtasks e feed_post; o revisor (review), complete_task e feed_post
    const leader = setup({ script })
    await leader.handle.execute(assign('r1'))
    const reviewer = setup({ script })
    await reviewer.handle.execute(assign('r2', { role: 'review' }))

    expect(leader.events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: 'Dividindo.' },
      {
        type: 'feed.post',
        runId: 'r1',
        agentId: 'agent-1',
        kind: 'decision',
        text: 'Vamos de OAuth',
        targetSquadId: null,
      },
      { type: 'task.subtasks', runId: 'r1', taskId: 'task-1', subtasks },
      { type: 'agent.profile', runId: 'r1', agentId: 'agent-1', profile },
      expect.objectContaining({
        type: 'run.finished',
        seq: 2,
        status: 'completed',
      }),
    ])
    expect(reviewer.events.map((event) => event.type)).toEqual([
      'run.started',
      'run.delta',
      'feed.post',
      'agent.profile',
      'task.complete',
      'run.finished',
    ])
    expect(reviewer.events[4]).toEqual({
      type: 'task.complete',
      runId: 'r2',
      taskId: 'task-1',
      outcome: 'rework',
      note: 'Falta teste',
    })
  })

  it('chunks of tools the role does not have never become events', async () => {
    const script: Script = async function* () {
      yield { kind: 'subtasks', subtasks: [] }
      yield { kind: 'completion', outcome: 'done', note: '' }
      yield {
        kind: 'plan',
        proposal: {
          title: 'x',
          summary: '',
          estimateUsd: 0,
          estimateMinutes: 1,
          tasks: [],
        },
      }
      yield {
        kind: 'approval',
        proposal: { roleId: 'r', squad: { newName: 's' }, reason: 'r' },
      }
      yield done()
    }
    // `document` só tem complete_task: sem feed_post, o post é ignorado
    const documenter = setup({
      script: async function* () {
        yield {
          kind: 'feed',
          post: { kind: 'message', text: 'oi', targetSquadId: null },
        }
        yield done()
      },
    })
    await documenter.handle.execute(assign('r0', { role: 'document' }))
    const worker = setup({ script })
    await worker.handle.execute(assign('r1', { role: 'work' }))
    // sem `taskId` não há tarefa para distribuir nem concluir
    const noTask = setup({ script })
    await noTask.handle.execute(assign('r2', { taskId: null }))
    const noTaskReview = setup({ script })
    await noTaskReview.handle.execute(
      assign('r3', { role: 'review', taskId: null }),
    )

    for (const { events } of [documenter, worker, noTask, noTaskReview]) {
      expect(events.map((event) => event.type)).toEqual([
        'run.started',
        'run.finished',
      ])
    }
  })

  it('workspace error finishes failed with NO_GIT_MESSAGE', async () => {
    const { handle, events, inputs, opened } = setup({
      ensure: () => Promise.reject(new WorkspaceError(NO_GIT_MESSAGE)),
    })

    await handle.execute(assign('r1'))

    expect(inputs).toEqual([])
    expect(opened).toEqual([])
    expect(events).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      {
        type: 'run.finished',
        runId: 'r1',
        seq: 1,
        status: 'failed',
        text: '',
        error: NO_GIT_MESSAGE,
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
      },
    ])

    const other = setup({ ensure: () => Promise.reject(new Error('boom')) })
    await other.handle.execute(assign('r2'))
    expect(other.events.at(-1)).toMatchObject({
      status: 'failed',
      error: REPLY_FAILED,
    })
  })

  it('chat run of the same agent waits for the task run', async () => {
    const gates = new Map<string, ReturnType<typeof gate>>()
    const { handle, chatHandle, inputs, events } = setup({
      script: async function* (input) {
        const g = gate()
        gates.set(input.text, g)
        await g.promise
        yield done({ text: input.text })
      },
    })

    const task = handle.execute(assign('r1'))
    await tick()
    await tick()
    const reply = chatHandle.execute(chat('r2'))
    await tick()
    await tick()

    expect(inputs.map((input) => input.text)).toEqual(['Divida a tarefa 1'])
    expect(events.filter((e) => 'runId' in e && e.runId === 'r2')).toEqual([])

    gates.get('Divida a tarefa 1')?.open()
    await task
    await tick()
    await tick()
    expect(inputs.map((input) => input.text)).toEqual([
      'Divida a tarefa 1',
      'r2',
    ])
    gates.get('r2')?.open()
    await reply
  })

  it('resent task.assign for a finished run is acked and ignored', async () => {
    const started = gate()
    const release = gate()
    const { handle, inputs, events } = setup({
      script: async function* () {
        started.open()
        await release.promise
        yield done()
      },
    })

    const first = handle.execute(assign('r1'))
    await started.promise
    // reenviado enquanto roda: não nasce uma segunda execução
    await handle.execute({ ...assign('r1'), id: 'cmd-again' })
    release.open()
    await first
    // reenviado depois do fim: resolve (o link manda o ack) sem rodar nem emitir nada
    await handle.execute({ ...assign('r1'), id: 'cmd-later' })

    expect(inputs).toHaveLength(1)
    expect(events.map((event) => event.type)).toEqual([
      'run.started',
      'run.finished',
    ])
  })
})
