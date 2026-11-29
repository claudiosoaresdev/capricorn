import { beforeEach, describe, expect, it } from 'vitest'

import type { CloudCommand, TaskAssignCommand } from '@capricorn/agents'
import type { PlanRecord } from '@capricorn/database'

import { seedAgent } from '../../testing/hiring-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import {
  PLAN_NOW,
  seedPlan,
  seedPlanWorld,
  seedTaskRun,
  setTask,
  topTask,
} from '../../testing/plan-world.js'
import { ConflictError } from '../errors.js'
import {
  AgentGoneError,
  DispatchConflictError,
  dispatchTask,
  REPLY_THREAD_SIZE,
  SYSTEM_AUTHOR,
  type TaskDispatchDeps,
} from './task-dispatch.js'

let repos: InMemoryAgentRepositories
let deps: TaskDispatchDeps
let online: boolean
let sent: { runnerId: string; command: CloudCommand }[]
let plan: PlanRecord
let ids: number

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  await seedPlanWorld(repos)
  plan = await seedPlan(repos)
  online = true
  sent = []
  ids = 0
  deps = {
    ...repos,
    users: {
      findById: async (id) => (id === 'u1' ? { name: 'Ana' } : null),
    },
    hub: {
      isOnline: () => online,
      send: (runnerId, command) => {
        if (!online) return false
        sent.push({ runnerId, command })
        return true
      },
    },
    clock: { now: () => PLAN_NOW },
    ids: { next: () => `id-${++ids}` },
  }
})

const payloadOf = (runId: string) =>
  ([...repos.data.commands.values()].find(
    (c) => (c.payload as TaskAssignCommand['payload']).runId === runId,
  )!.payload ?? null) as TaskAssignCommand['payload']

const thread = (taskId: string) =>
  repos.feed.createTaskThread('acme', 'p1', taskId)

describe('dispatchTask', () => {
  it('distribute: run, task taken and task.assign in the plan worktree with the squad', async () => {
    const task = topTask(repos, plan.id, 1)
    const { id: threadId } = await thread(task.id)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task,
      threadId,
      role: 'distribute',
      agentId: 'iara',
      resume: false,
      note: 'Faltou o FAQ',
    })

    expect(repos.data.runs.get(runId)).toMatchObject({
      chatId: null,
      taskId: task.id,
      threadId,
      taskRole: 'distribute',
      agentId: 'iara',
      squadId: 'launches',
      status: 'queued',
    })
    expect(repos.data.tasks.get(task.id)!.currentRunId).toBe(runId)
    const payload = payloadOf(runId)
    expect(payload).toMatchObject({
      type: 'task.assign',
      runId,
      projectId: 'p1',
      agentId: 'iara',
      planId: plan.id,
      taskId: task.id,
      threadId,
      role: 'distribute',
      workspace: {
        slug: 'central-de-ajuda',
        branch: 'capricorn/plan-central-de-ajuda',
        commitMessage: 'Central de ajuda: tarefa 1 · Tarefa 1',
      },
      resumeSessionId: null,
      squadMembers: [
        { agentId: 'iara', name: 'Iara' },
        { agentId: 'kim', name: 'Kim' },
        { agentId: 'bia', name: 'Bia' },
      ],
    })
    expect(payload.agent).toMatchObject({
      agentId: 'iara',
      squadName: 'Lançamentos',
      squadLeaderName: 'Iara',
    })
    expect(payload.agent).not.toHaveProperty('hiring')
    expect(payload.agent).not.toHaveProperty('planning')
    expect(payload.permissions).toBeDefined()
    expect(payload.prompt).toContain('Tarefa 1: Tarefa 1\nAceite: Aceite 1')
    expect(payload.prompt).toContain('Squad Lançamentos:')
    expect(payload.prompt).toContain('- kim: Kim, ')
    expect(payload.prompt).toContain('Orientação: Faltou o FAQ')
    expect(payload.prompt).not.toContain('O pedido anterior expirou')
    expect(sent).toEqual([
      {
        runnerId: 'runner-1',
        command: expect.objectContaining({ type: 'task.assign' }),
      },
    ])
  })

  it('runner offline: the command waits in the queue', async () => {
    online = false
    const task = topTask(repos, plan.id, 1)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task,
      threadId: (await thread(task.id)).id,
      role: 'distribute',
      agentId: 'iara',
      resume: false,
      note: null,
    })

    expect(payloadOf(runId).runId).toBe(runId)
    expect(sent).toEqual([])
  })

  it('resume maps only to resumeSessionId; a fresh session when the task has none', async () => {
    const task = topTask(repos, plan.id, 1)
    const input = {
      projectId: 'p1',
      plan,
      threadId: (await thread(task.id)).id,
      role: 'distribute' as const,
      agentId: 'iara',
      resume: true,
      note: null,
    }

    const first = await dispatchTask(deps, { ...input, task })
    setTask(repos, task.id, { currentRunId: null })
    const second = await dispatchTask(deps, {
      ...input,
      task: { ...task, sessionId: 'sess-1' },
    })

    expect(first.runId).not.toBe(second.runId)
    expect(payloadOf(first.runId).resumeSessionId).toBeNull()
    expect(payloadOf(second.runId).resumeSessionId).toBe('sess-1')
    expect(payloadOf(second.runId).prompt).not.toContain(
      'O pedido anterior expirou',
    )
  })

  it('resumedAfterExpiry (Retomar) asks again in the prompt', async () => {
    const task = topTask(repos, plan.id, 1)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task: { ...task, sessionId: 'sess-1' },
      threadId: (await thread(task.id)).id,
      role: 'distribute',
      agentId: 'iara',
      resume: true,
      note: null,
      resumedAfterExpiry: true,
    })

    expect(payloadOf(runId).prompt).toContain(
      'O pedido anterior expirou sem decisão. Peça de novo o que precisar.',
    )
    expect(payloadOf(runId).resumeSessionId).toBe('sess-1')
  })

  it('a task that already has a current run is never dispatched twice', async () => {
    const task = topTask(repos, plan.id, 1)
    setTask(repos, task.id, { currentRunId: 'run-other' })

    await expect(
      dispatchTask(deps, {
        projectId: 'p1',
        plan,
        task,
        threadId: (await thread(task.id)).id,
        role: 'distribute',
        agentId: 'iara',
        resume: false,
        note: null,
      }),
    ).rejects.toBeInstanceOf(DispatchConflictError)

    expect(
      [...repos.data.runs.values()].filter((r) => r.taskId === task.id),
    ).toEqual([])
    expect(repos.data.commands.size).toBe(0)
    expect(sent).toEqual([])
  })

  it('project without a computer → 409 project_without_runner, nothing written', async () => {
    const other = await seedPlan(repos, { projectId: 'p2', chatId: 'c2' })
    const task = topTask(repos, other.id, 1)

    const error = await dispatchTask(deps, {
      projectId: 'p2',
      plan: other,
      task,
      threadId: null,
      role: 'distribute',
      agentId: 'iara',
      resume: false,
      note: null,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ code: 'project_without_runner' })
    expect(repos.data.commands.size).toBe(0)
  })

  it('agent that no longer exists → error, nothing written', async () => {
    const task = topTask(repos, plan.id, 1)

    await expect(
      dispatchTask(deps, {
        projectId: 'p1',
        plan,
        task,
        threadId: null,
        role: 'work',
        agentId: 'ghost',
        resume: false,
        note: null,
      }),
    ).rejects.toThrow('O agente não está mais no squad.')
    expect(repos.data.commands.size).toBe(0)
  })

  it('agent of another company than the plan → AgentGoneError with the name', async () => {
    repos.data.agents.get('kim')!.companyId = 'beta'
    const task = topTask(repos, plan.id, 1)

    const error = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task,
      threadId: null,
      role: 'work',
      agentId: 'kim',
      resume: false,
      note: null,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AgentGoneError)
    expect((error as Error).message).toBe('Kim não está mais no squad.')
    expect(repos.data.commands.size).toBe(0)
  })

  it('distribute of a squad that is gone: no squad and no members', async () => {
    const task = topTask(repos, plan.id, 1)
    setTask(repos, task.id, { squadId: 'gone' })

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task: { ...task, squadId: 'gone' },
      threadId: null,
      role: 'distribute',
      agentId: 'iara',
      resume: false,
      note: null,
    })

    expect(payloadOf(runId).squadMembers).toEqual([])
    expect(payloadOf(runId).prompt).not.toContain('Squad Lançamentos:')
  })

  it('squad member whose role is gone shows the fallback title', async () => {
    seedAgent(repos, {
      id: 'zoe',
      name: 'Zoe',
      roleId: 'marketing.sumiu',
      squadId: 'launches',
    })
    const task = topTask(repos, plan.id, 1)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task,
      threadId: null,
      role: 'distribute',
      agentId: 'iara',
      resume: false,
      note: null,
    })

    expect(payloadOf(runId).prompt).toContain('- zoe: Zoe, Agente (')
  })

  it('subtask work: the prompt has the mother task and the subtask; no squad', async () => {
    const mother = topTask(repos, plan.id, 1)
    const [subtask] = await repos.plans.createSubtasks(mother.id, [
      { title: 'Escrever o FAQ', detail: 'Dez perguntas', assigneeId: 'kim' },
    ])
    const { id: threadId } = await thread(mother.id)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task: subtask!,
      threadId,
      role: 'work',
      agentId: 'kim',
      resume: false,
      note: null,
    })

    const payload = payloadOf(runId)
    expect(payload.taskId).toBe(subtask!.id)
    expect(payload.squadMembers).toEqual([])
    expect(payload.prompt).toContain('Tarefa 1: Tarefa 1\nAceite: Aceite 1')
    expect(payload.prompt).toContain('Subtarefa: Escrever o FAQ\nDez perguntas')
    // o commit da subtarefa: o número da mãe e o título da subtarefa
    expect(payload.workspace?.commitMessage).toBe(
      'Central de ajuda: tarefa 1 · Escrever o FAQ',
    )
    expect(repos.data.tasks.get(subtask!.id)!.currentRunId).toBe(runId)
  })

  it('review: the reports of this round go in the prompt', async () => {
    const mother = topTask(repos, plan.id, 1)
    const [old] = await repos.plans.createSubtasks(mother.id, [
      { title: 'Rodada velha', detail: '', assigneeId: 'kim' },
    ])
    setTask(repos, mother.id, { reworks: 1 })
    const [first, second] = await repos.plans.createSubtasks(mother.id, [
      { title: 'FAQ', detail: '', assigneeId: 'kim' },
      { title: 'Busca', detail: '', assigneeId: 'bia' },
    ])
    seedTaskRun(repos, old!, {
      id: 'run-old',
      agentId: 'kim',
      role: 'work',
      status: 'completed',
    })
    seedTaskRun(repos, first!, {
      id: 'run-faq',
      agentId: 'kim',
      role: 'work',
      status: 'completed',
    })
    seedTaskRun(repos, second!, {
      id: 'run-busca',
      agentId: 'bia',
      role: 'work',
      status: 'completed',
    })
    const { id: threadId } = await thread(mother.id)
    const post = (fields: Parameters<typeof repos.feed.createPost>[0]) =>
      repos.feed.createPost(fields)
    await post({
      threadId,
      type: 'report',
      authorKind: 'agent',
      authorAgentId: 'kim',
      text: 'Velho',
      runId: 'run-old',
    })
    await post({
      threadId,
      type: 'report',
      authorKind: 'agent',
      authorAgentId: 'kim',
      text: 'FAQ pronto',
      runId: 'run-faq',
    })
    await post({
      threadId,
      type: 'message',
      authorKind: 'agent',
      authorAgentId: 'bia',
      text: 'Conversa',
      runId: 'run-busca',
    })
    await post({
      threadId,
      type: 'report',
      authorKind: 'system',
      text: 'Sem execução',
    })
    await post({
      threadId,
      type: 'report',
      authorKind: 'agent',
      authorAgentId: 'bia',
      text: 'Execução sumiu',
      runId: 'run-gone',
    })
    await post({
      threadId,
      type: 'report',
      authorKind: 'agent',
      authorAgentId: 'bia',
      text: 'Busca pronta',
      runId: 'run-busca',
    })

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task: { ...mother, reworks: 1 },
      threadId,
      role: 'review',
      agentId: 'iara',
      resume: false,
      note: null,
    })

    const { prompt } = payloadOf(runId)
    expect(prompt).toContain(
      'Relatos:\nKim · FAQ:\nFAQ pronto\nBia · Busca:\nBusca pronta',
    )
    expect(prompt).not.toContain('Velho')
    expect(prompt).not.toContain('Conversa')
    expect(prompt).not.toContain('Execução sumiu')
  })

  it('document (Capri): the plan ficha, no hiring nor planning in the brief', async () => {
    const document = topTask(repos, plan.id, 3)

    const { runId } = await dispatchTask(deps, {
      projectId: 'p1',
      plan,
      task: document,
      threadId: (await thread(document.id)).id,
      role: 'document',
      agentId: 'capri',
      resume: false,
      note: null,
    })

    const payload = payloadOf(runId)
    expect(payload.prompt).toContain(
      'Escreva ou atualize docs/funcionalidades/central-de-ajuda.md',
    )
    expect(payload.agent).toMatchObject({ agentId: 'capri', rank: 'legend' })
    expect(payload.agent).not.toHaveProperty('hiring')
    expect(payload.agent).not.toHaveProperty('planning')
    expect(repos.data.runs.get(runId)!.squadId).toBeNull()
  })

  describe('reply (Task 16)', () => {
    it('in the Geral: no plan, no workspace, the thread in the prompt', async () => {
      const general = await repos.feed.findOrCreateGeneral('acme', 'p1')
      const write = (
        fields: Partial<Parameters<typeof repos.feed.createPost>[0]>,
      ) =>
        repos.feed.createPost({
          threadId: general.id,
          type: 'message',
          authorKind: 'agent',
          text: '',
          ...fields,
        })
      await write({ authorAgentId: 'kim', text: 'Oi' })
      await write({ authorAgentId: 'ghost', text: 'Sumi' })
      await write({ authorKind: 'person', authorUserId: 'u1', text: '@Kim?' })
      await write({ authorKind: 'person', authorUserId: 'u9', text: 'E eu' })
      await write({ authorKind: 'system', text: 'Plano começou' })

      const { runId } = await dispatchTask(deps, {
        projectId: 'p1',
        plan: null,
        task: null,
        threadId: general.id,
        role: 'reply',
        agentId: 'kim',
        resume: true,
        note: null,
      })

      const payload = payloadOf(runId)
      expect(payload).toMatchObject({
        planId: null,
        taskId: null,
        threadId: general.id,
        workspace: null,
        resumeSessionId: null,
        squadMembers: [],
      })
      expect(payload.prompt).toContain('Responda na thread em até 5 linhas.')
      expect(payload.prompt).toContain('Tarefa 0: Geral')
      expect(payload.prompt).toContain(
        `Thread:\nKim: Oi\nAgente: Sumi\nAna: @Kim?\nu9: E eu\n${SYSTEM_AUTHOR}: Plano começou`,
      )
      expect(repos.data.runs.get(runId)).toMatchObject({
        taskId: null,
        taskRole: 'reply',
      })
      expect(REPLY_THREAD_SIZE).toBe(20)
    })

    it('in a task thread: never takes the task', async () => {
      const task = topTask(repos, plan.id, 1)
      setTask(repos, task.id, { currentRunId: 'run-busy' })
      const { id: threadId } = await thread(task.id)

      const { runId } = await dispatchTask(deps, {
        projectId: 'p1',
        plan,
        task,
        threadId,
        role: 'reply',
        agentId: 'kim',
        resume: false,
        note: null,
      })

      expect(repos.data.tasks.get(task.id)!.currentRunId).toBe('run-busy')
      expect(payloadOf(runId)).toMatchObject({
        taskId: task.id,
        workspace: { slug: 'central-de-ajuda' },
      })
    })
  })
})
