import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CloudCommand, TaskAssignCommand } from '@capricorn/agents'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { PlanRecord } from '@capricorn/database'

import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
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
  subtasksOf,
  topTask,
} from '../../testing/plan-world.js'
import { companiesOf, seedSpend } from '../../testing/spending-world.js'
import { systemPostText } from '../services/feed-posts.js'
import {
  AdvancePlans,
  PlanStepError,
  PlanWithoutRunnerError,
} from './advance-plans.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let online: boolean
let sent: { runnerId: string; command: CloudCommand }[]
let useCase: AdvancePlans
let plan: PlanRecord
let ids: number

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedPlanWorld(repos)
  online = true
  sent = []
  ids = 0
  useCase = new AdvancePlans({
    ...repos,
    companies: companiesOf({ id: 'acme', name: 'Acme' }),
    users: { findById: async () => null },
    hub: {
      isOnline: () => online,
      send: (runnerId, command) => {
        if (!online) return false
        sent.push({ runnerId, command })
        return true
      },
    },
    audit,
    clock: { now: () => PLAN_NOW },
    ids: { next: () => `id-${++ids}` },
  })
})

const runsOf = (taskId: string) =>
  [...repos.data.runs.values()].filter((r) => r.taskId === taskId)
const assigns = () =>
  [...repos.data.commands.values()]
    .filter((c) => c.type === 'task.assign')
    .map((c) => c.payload as TaskAssignCommand['payload'])
const postsOf = async (taskId: string) => {
  const thread = await repos.feed.createTaskThread('acme', 'p1', taskId)
  return repos.data.feedPosts.filter((p) => p.threadId === thread.id)
}
const planStatus = (id = plan.id) => repos.data.plans.get(id)!.status

/** Tarefa 1 entregue e o Verificar pronto (para os testes do fim do plano). */
async function workDone() {
  const work = topTask(repos, plan.id, 1)
  setTask(repos, work.id, { status: 'done', leaderId: 'iara' })
  return work
}

describe('AdvancePlans', () => {
  beforeEach(async () => {
    plan = await seedPlan(repos)
  })

  it('start → work task with leader dispatches task.assign distribute in the plan workspace', async () => {
    await useCase.execute()

    const task = topTask(repos, plan.id, 1)
    const [run] = runsOf(task.id)
    expect(task).toMatchObject({
      status: 'distributing',
      leaderId: 'iara',
      solo: false,
      currentRunId: run!.id,
    })
    const thread = await repos.feed.createTaskThread('acme', 'p1', task.id)
    expect(run).toMatchObject({
      agentId: 'iara',
      chatId: null,
      taskRole: 'distribute',
      threadId: thread.id,
      squadId: 'launches',
      status: 'queued',
    })
    expect(assigns()).toEqual([
      expect.objectContaining({
        runId: run!.id,
        role: 'distribute',
        planId: plan.id,
        taskId: task.id,
        workspace: {
          slug: 'central-de-ajuda',
          branch: 'capricorn/plan-central-de-ajuda',
          commitMessage: 'Central de ajuda: tarefa 1 · Tarefa 1',
        },
        resumeSessionId: null,
      }),
    ])
    expect(sent.map((s) => s.runnerId)).toEqual(['runner-1'])
    expect((await postsOf(task.id)).map((p) => [p.authorKind, p.text])).toEqual(
      [['system', systemPostText.handoffToLeader('Iara', 'Lançamentos')]],
    )
    expect(planStatus()).toBe('running')
  })

  it('does not dispatch while the current run is queued or running', async () => {
    await useCase.execute()
    await useCase.execute()
    const task = topTask(repos, plan.id, 1)
    await repos.runs.transition(task.currentRunId!, ['queued'], {
      status: 'running',
    })
    await useCase.execute()

    expect(runsOf(task.id)).toHaveLength(1)
    expect(assigns()).toHaveLength(1)
    expect(sent).toHaveLength(1)
  })

  it('runner offline keeps the command queued', async () => {
    online = false

    await useCase.execute()

    const task = topTask(repos, plan.id, 1)
    expect(task.status).toBe('distributing')
    expect(assigns()).toHaveLength(1)
    expect(sent).toEqual([])
  })

  it('spending limit at 100% pauses the task as paused_no_credit', async () => {
    await repos.spending.setLimit({
      companyId: 'acme',
      squadId: 'launches',
      amountUsd: 1,
      userId: 'u1',
      now: PLAN_NOW,
    })
    seedSpend(repos, { usd: 1, squadId: 'launches' })

    await useCase.execute()

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'paused_no_credit',
      pendingRole: 'distribute',
      currentRunId: null,
    })
    expect(assigns()).toEqual([])
    expect(planStatus()).toBe('no_credit')
  })

  it('a failure of the spending gate that is not the limit aborts the plan round', async () => {
    vi.spyOn(repos.spending, 'listLimits').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute()).rejects.toThrow('banco caiu')
    expect(assigns()).toEqual([])
  })

  it('squad without a leader waits (waiting_leader) and posts once', async () => {
    const other = await seedPlan(repos, {
      chatId: 'c2',
      slug: 'outro',
      tasks: [{ squadId: 'content' }],
    })

    await useCase.execute()
    await useCase.execute()

    const task = topTask(repos, other.id, 1)
    expect(task.status).toBe('waiting_leader')
    expect((await postsOf(task.id)).map((p) => p.text)).toEqual([
      systemPostText.waitingLeader,
    ])
  })

  it('squad of one: solo subtask, then work dispatched to it in the mother thread', async () => {
    seedSquad(repos, { id: 'solo', name: 'Solo', sector: 'marketing' })
    seedAgent(repos, {
      id: 'leo',
      name: 'Leo',
      roleId: 'marketing.campaign-strategist',
      squadId: 'solo',
    })
    const other = await seedPlan(repos, {
      chatId: 'c2',
      slug: 'solo',
      tasks: [{ title: 'Landing', squadId: 'solo' }],
    })

    await useCase.execute()
    const mother = topTask(repos, other.id, 1)
    expect(mother).toMatchObject({ status: 'working', solo: true })
    const [subtask] = subtasksOf(repos, mother.id)
    expect(subtask).toMatchObject({
      title: 'Landing',
      assigneeId: 'leo',
      status: 'pending',
      round: 0,
    })

    await useCase.execute()
    const thread = await repos.feed.createTaskThread('acme', 'p1', mother.id)
    expect(assigns().find((a) => a.taskId === subtask!.id)).toMatchObject({
      role: 'work',
      agentId: 'leo',
      threadId: thread.id,
    })
    expect(repos.data.tasks.get(subtask!.id)!.status).toBe('working')
  })

  it('a failed run is retried once with a new run and resumeSessionId only, then fails', async () => {
    await useCase.execute()
    const task = topTask(repos, plan.id, 1)
    const first = task.currentRunId!
    await repos.runs.update(first, {
      status: 'failed',
      error: 'Caiu',
      sessionId: 'sess-1',
    })

    await useCase.execute()

    const retried = topTask(repos, plan.id, 1)
    expect(retried).toMatchObject({
      status: 'distributing',
      attempts: 1,
      sessionId: 'sess-1',
    })
    expect(retried.currentRunId).not.toBe(first)
    expect(repos.data.runs.get(first)!.status).toBe('failed')
    const retry = assigns().find((a) => a.runId === retried.currentRunId)!
    expect(retry.resumeSessionId).toBe('sess-1')
    expect(retry.prompt).not.toContain('O pedido anterior expirou')

    await repos.runs.update(retried.currentRunId!, { status: 'failed' })
    await useCase.execute()

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'failed',
      failureReason: 'Terminou sem concluir a etapa.',
      currentRunId: null,
    })
    expect(runsOf(task.id)).toHaveLength(2)
    expect(planStatus()).toBe('failed')
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        action: 'task.failed',
        subjectType: 'Task',
        subjectId: task.id,
        metadata: { planId: plan.id, reason: 'Terminou sem concluir a etapa.' },
      }),
    )
    expect((await postsOf(task.id)).at(-1)!.text).toBe(
      systemPostText.failed('Tarefa 1', 2),
    )
  })

  it('retry without a session starts a fresh one', async () => {
    await useCase.execute()
    const first = topTask(repos, plan.id, 1).currentRunId!
    await repos.runs.update(first, { status: 'cancelled' })

    await useCase.execute()

    const retried = topTask(repos, plan.id, 1)
    expect(retried.sessionId).toBeNull()
    expect(
      assigns().find((a) => a.runId === retried.currentRunId)!.resumeSessionId,
    ).toBeNull()
  })

  it('a task run ended by an expired approval pauses the task (paused_no_approval)', async () => {
    await useCase.execute()
    const task = topTask(repos, plan.id, 1)
    setTask(repos, task.id, { pausedApprovalId: 'a-perm' })
    await repos.runs.update(task.currentRunId!, { status: 'cancelled' })

    await useCase.execute()

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'paused_no_approval',
      pendingRole: 'distribute',
      currentRunId: null,
    })
    expect(runsOf(task.id)).toHaveLength(1)
    expect(planStatus()).toBe('paused')
    expect((await postsOf(task.id)).at(-1)!.text).toBe(
      systemPostText.pausedNoApproval('Iara'),
    )
  })

  it('review: subtasks finishing move the mother to reviewing with their reports', async () => {
    const mother = topTask(repos, plan.id, 1)
    setTask(repos, mother.id, { status: 'working', leaderId: 'iara' })
    const [faq] = await repos.plans.createSubtasks(mother.id, [
      { title: 'FAQ', detail: 'Dez perguntas', assigneeId: 'kim' },
    ])
    setTask(repos, faq!.id, { status: 'working' })
    seedTaskRun(repos, faq!, {
      id: 'run-faq',
      agentId: 'kim',
      role: 'work',
      status: 'completed',
      text: 'FAQ pronto',
      sessionId: 'sess-kim',
    })

    await useCase.execute()

    expect(repos.data.tasks.get(faq!.id)).toMatchObject({
      status: 'done',
      currentRunId: null,
      sessionId: 'sess-kim',
    })
    const review = topTask(repos, plan.id, 1)
    expect(review.status).toBe('reviewing')
    const payload = assigns().find((a) => a.runId === review.currentRunId)!
    expect(payload.role).toBe('review')
    expect(payload.prompt).toContain('Relatos:\nKim · FAQ:\nFAQ pronto')
    expect(
      (await postsOf(mother.id)).map((p) => [p.type, p.authorAgentId, p.text]),
    ).toEqual([['report', 'kim', 'FAQ pronto']])
  })

  describe('verifier candidate', () => {
    beforeEach(async () => {
      const work = await workDone()
      await repos.plans.createSubtasks(work.id, [
        { title: 'FAQ', detail: '', assigneeId: 'kim' },
      ])
    })

    it('verifier candidate skips Capri, delivered agents and ranks below specialist', async () => {
      // Kim (elite) entregou; Capri (legend) é a Capri; Bia (operator) não alcança
      repos.data.agents.get('bia')!.rank = 'operator'
      repos.data.agents.get('rui')!.rank = 'specialist'
      repos.data.agents.get('vera')!.rank = 'elite'

      await useCase.execute()

      const verify = topTask(repos, plan.id, 2)
      expect(verify).toMatchObject({
        status: 'working',
        verifierId: 'vera',
        assigneeId: 'vera',
      })
      expect(assigns().at(-1)).toMatchObject({
        role: 'verify',
        agentId: 'vera',
        taskId: verify.id,
      })
    })

    it('same rank: the one hired first', async () => {
      repos.data.agents.get('rui')!.rank = 'specialist'
      repos.data.agents.get('vera')!.rank = 'specialist'

      await useCase.execute()

      expect(topTask(repos, plan.id, 2).verifierId).toBe('vera')
    })

    it('nobody left: waiting_reviewer', async () => {
      await useCase.execute()

      const verify = topTask(repos, plan.id, 2)
      expect(verify.status).toBe('waiting_reviewer')
      expect((await postsOf(verify.id)).map((p) => p.text)).toEqual([
        systemPostText.waitingReviewer,
      ])
    })
  })

  it('document done writes the Capri chat message and the Geral report and completes the plan', async () => {
    await workDone()
    setTask(repos, topTask(repos, plan.id, 2).id, { status: 'done' })
    const document = topTask(repos, plan.id, 3)
    setTask(repos, document.id, {
      status: 'working',
      assigneeId: 'capri',
      outcome: 'done',
    })
    seedTaskRun(repos, document, {
      id: 'run-doc',
      agentId: 'capri',
      role: 'document',
      status: 'completed',
      text: 'Central pronta. Ficha em docs/funcionalidades/central-de-ajuda.md.',
    })

    await useCase.execute()

    expect(topTask(repos, plan.id, 3)).toMatchObject({
      status: 'done',
      currentRunId: null,
    })
    expect(repos.data.plans.get(plan.id)).toMatchObject({
      status: 'completed',
      finishedAt: PLAN_NOW,
    })
    expect(repos.data.messages).toEqual([
      expect.objectContaining({
        chatId: 'chat-capri',
        role: 'agent',
        status: 'done',
        runId: 'run-doc',
        text: 'Central pronta. Ficha em docs/funcionalidades/central-de-ajuda.md.',
      }),
    ])
    const general = await repos.feed.findOrCreateGeneral('acme', 'p1')
    expect(
      repos.data.feedPosts
        .filter((p) => p.threadId === general.id)
        .map((p) => [p.type, p.authorKind, p.authorAgentId, p.text]),
    ).toEqual([
      [
        'report',
        'agent',
        'capri',
        'Central pronta. Ficha em docs/funcionalidades/central-de-ajuda.md.',
      ],
    ])
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        action: 'plan.completed',
        subjectType: 'Plan',
        subjectId: plan.id,
        metadata: { projectId: 'p1', slug: 'central-de-ajuda' },
      }),
    )

    // concluído sai do varredor
    await useCase.execute()
    expect(repos.data.messages).toHaveLength(1)
  })

  it('document done on a plan cancelled after the read: no message, no report', async () => {
    await workDone()
    setTask(repos, topTask(repos, plan.id, 2).id, { status: 'done' })
    const document = topTask(repos, plan.id, 3)
    setTask(repos, document.id, {
      status: 'working',
      assigneeId: 'capri',
      outcome: 'done',
    })
    seedTaskRun(repos, document, {
      id: 'run-doc',
      agentId: 'capri',
      role: 'document',
      status: 'completed',
      text: 'Pronto',
    })
    const [read] = await repos.plans.listActive()
    vi.spyOn(repos.plans, 'listActive').mockResolvedValueOnce([read!])
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'cancelled',
    })

    await expect(useCase.execute()).resolves.toBeUndefined()

    expect(planStatus()).toBe('cancelled')
    expect(topTask(repos, plan.id, 3).status).toBe('working')
    expect(repos.data.messages).toEqual([])
    expect(repos.data.feedPosts).toEqual([])
    expect(audit.events).toEqual([])
  })

  it('document start dispatches the Capri with the ficha', async () => {
    await workDone()
    setTask(repos, topTask(repos, plan.id, 2).id, { status: 'done' })

    await useCase.execute()

    expect(assigns().at(-1)).toMatchObject({
      role: 'document',
      agentId: 'capri',
    })
    expect(assigns().at(-1)!.prompt).toContain(
      'docs/funcionalidades/central-de-ajuda.md',
    )
  })

  it('company without the Capri: the Documentar waits without an agent', async () => {
    repos.data.agents.delete('capri')

    await useCase.execute()

    expect(topTask(repos, plan.id, 1).status).toBe('distributing')
  })

  it('cancelled plan is not advanced', async () => {
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'cancelled',
    })

    await useCase.execute()
    await useCase.advance(plan.id)

    expect(topTask(repos, plan.id, 1).status).toBe('pending')
    expect(assigns()).toEqual([])
    expect(planStatus()).toBe('cancelled')
  })

  it('never overwrites a plan cancelled after the read', async () => {
    await useCase.execute()
    const [read] = await repos.plans.listActive()
    // lido como "sem crédito", mas cancelado antes de gravar o status
    vi.spyOn(repos.plans, 'listActive').mockResolvedValueOnce([
      { ...read!, status: 'no_credit' },
    ])
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'cancelled',
    })

    await useCase.execute()

    expect(planStatus()).toBe('cancelled')
  })

  it('a lost guard rolls back the task actions and stops the plan for this round', async () => {
    const other = await seedPlan(repos, {
      chatId: 'c2',
      slug: 'dois',
      tasks: [{ squadId: 'launches' }, { squadId: 'launches' }],
    })
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'completed',
    })
    vi.spyOn(repos.plans, 'updateTask').mockResolvedValueOnce(false)

    await useCase.execute()

    for (const n of [1, 2]) {
      expect(topTask(repos, other.id, n)).toMatchObject({
        status: 'pending',
        currentRunId: null,
      })
    }
    expect(repos.data.runs.size).toBe(0)
    expect(assigns()).toEqual([])
    expect(repos.data.feedPosts).toEqual([])
    expect(sent).toEqual([])

    // a próxima rodada relê e despacha as duas
    await useCase.execute()
    expect(assigns()).toHaveLength(2)
  })

  it('a group that throws is undone and skipped; the next group still runs', async () => {
    const other = await seedPlan(repos, {
      chatId: 'c2',
      slug: 'dois',
      tasks: [{ squadId: 'launches' }, { squadId: 'launches' }],
    })
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'completed',
    })
    vi.spyOn(repos.cloudCommands, 'enqueue').mockRejectedValueOnce(
      new Error('fila caiu'),
    )

    const error = await useCase.execute().catch((e: unknown) => e)

    const first = topTask(repos, other.id, 1)
    expect(error).toBeInstanceOf(PlanStepError)
    expect(error).toMatchObject({ planId: other.id, taskId: first.id })
    expect((error as Error).message).toContain('fila caiu')
    expect(first).toMatchObject({
      status: 'pending',
      currentRunId: null,
      leaderId: null,
    })
    expect(runsOf(first.id)).toEqual([])
    expect(await postsOf(first.id)).toEqual([])
    expect(topTask(repos, other.id, 2).status).toBe('distributing')
    expect(sent).toHaveLength(1)
  })

  describe('Verificar asks for rework', () => {
    /** O Verificar (Rui) terminou pedindo rework da tarefa 1. */
    async function verifyAskedRework() {
      const work = await workDone()
      await repos.plans.createSubtasks(work.id, [
        { title: 'FAQ', detail: '', assigneeId: 'kim' },
      ])
      repos.data.agents.get('rui')!.rank = 'specialist'
      await useCase.execute()
      const verify = topTask(repos, plan.id, 2)
      expect(verify).toMatchObject({ status: 'working', verifierId: 'rui' })
      setTask(repos, verify.id, {
        outcome: 'rework',
        outcomeNote: 'O critério 1 falhou',
      })
      await repos.runs.update(verify.currentRunId!, { status: 'completed' })
      return { work, verify }
    }

    it('the dependency and the Verificar change together', async () => {
      const { work, verify } = await verifyAskedRework()

      await useCase.execute()

      expect(topTask(repos, plan.id, 2)).toMatchObject({
        status: 'pending',
        currentRunId: null,
        outcome: null,
      })
      expect(topTask(repos, plan.id, 1)).toMatchObject({
        status: 'distributing',
        reworks: 1,
        reworkNote: 'O critério 1 falhou',
      })
      expect(assigns().at(-1)).toMatchObject({
        role: 'distribute',
        taskId: work.id,
        agentId: 'iara',
      })
      expect(runsOf(verify.id)).toHaveLength(1)
    })

    it('a dependency that cannot be sent back undoes the Verificar too (no re-run on unchanged work)', async () => {
      const { verify } = await verifyAskedRework()
      const verifyRun = verify.currentRunId
      vi.spyOn(repos.cloudCommands, 'enqueue').mockRejectedValueOnce(
        new Error('fila caiu'),
      )

      await expect(useCase.execute()).rejects.toBeInstanceOf(PlanStepError)

      // nada gravado: o Verificar continua com a execução terminada e a tarefa 1 entregue
      expect(topTask(repos, plan.id, 2)).toMatchObject({
        status: 'working',
        currentRunId: verifyRun,
        outcome: 'rework',
      })
      expect(topTask(repos, plan.id, 1).status).toBe('done')
      expect(runsOf(verify.id)).toHaveLength(1)

      // a próxima rodada aplica as duas juntas
      await useCase.execute()
      expect(topTask(repos, plan.id, 2).status).toBe('pending')
      expect(topTask(repos, plan.id, 1).status).toBe('distributing')
      expect(runsOf(verify.id)).toHaveLength(1)
    })

    it('a dependency whose leader left in the meantime: the whole group waits for the next round', async () => {
      await verifyAskedRework()
      const findDetail = repos.agents.findDetail.bind(repos.agents)
      vi.spyOn(repos.agents, 'findDetail').mockImplementation(async (id) =>
        id === 'iara' ? null : findDetail(id),
      )

      await expect(useCase.execute()).rejects.toBeInstanceOf(PlanStepError)

      expect(topTask(repos, plan.id, 2).status).toBe('working')
      expect(topTask(repos, plan.id, 1).status).toBe('done')
    })

    it('a dependency failing at the rework ceiling is audited with the group', async () => {
      const { work } = await verifyAskedRework()
      setTask(repos, work.id, { reworks: 2 })

      await useCase.execute()

      expect(topTask(repos, plan.id, 1)).toMatchObject({
        status: 'failed',
        failureReason: '3 reprovas',
      })
      expect(topTask(repos, plan.id, 2).status).toBe('pending')
      expect(audit.events).toContainEqual(
        expect.objectContaining({
          action: 'task.failed',
          subjectId: work.id,
        }),
      )
    })
  })

  it('a failure while preparing a dispatch skips that group too', async () => {
    vi.spyOn(repos.permissionExceptions, 'listActive').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute()).rejects.toBeInstanceOf(PlanStepError)
    expect(topTask(repos, plan.id, 1).status).toBe('pending')
  })

  it('a task that already has a current run stops the plan quietly', async () => {
    const update = repos.plans.updateTask.bind(repos.plans)
    vi.spyOn(repos.plans, 'updateTask')
      .mockImplementationOnce(update)
      .mockResolvedValueOnce(false)

    await expect(useCase.execute()).resolves.toBeUndefined()

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'pending',
      currentRunId: null,
    })
    expect(repos.data.runs.size).toBe(0)
    expect(assigns()).toEqual([])
  })

  describe('dispatch target gone', () => {
    /** Tarefa 1 distribuindo com a execução da Iara que falhou: a nova tentativa vai para ela. */
    async function failedOnce() {
      await useCase.execute()
      await repos.runs.update(topTask(repos, plan.id, 1).currentRunId!, {
        status: 'failed',
      })
    }

    it('agent removed: the task fails with "O agente não está mais no squad."', async () => {
      await failedOnce()
      repos.data.agents.delete('iara')

      await expect(useCase.execute()).resolves.toBeUndefined()

      const task = topTask(repos, plan.id, 1)
      expect(task).toMatchObject({
        status: 'failed',
        failureReason: 'O agente não está mais no squad.',
        currentRunId: null,
        pendingRole: null,
      })
      expect(runsOf(task.id)).toHaveLength(1)
      expect((await postsOf(task.id)).at(-1)!.text).toBe(
        systemPostText.failed('Tarefa 1', 2),
      )
      expect(audit.events).toContainEqual(
        expect.objectContaining({
          action: 'task.failed',
          subjectId: task.id,
          metadata: {
            planId: plan.id,
            reason: 'O agente não está mais no squad.',
          },
        }),
      )
      expect(planStatus()).toBe('failed')
    })

    it('agent moved to another company: the reason has the name', async () => {
      await failedOnce()
      repos.data.agents.get('iara')!.companyId = 'beta'

      await useCase.execute()

      expect(topTask(repos, plan.id, 1).failureReason).toBe(
        'Iara não está mais no squad.',
      )
    })

    it('subtask whose assignee left: the subtask fails, the plan keeps its status', async () => {
      const mother = topTask(repos, plan.id, 1)
      setTask(repos, mother.id, { status: 'working', leaderId: 'iara' })
      const [faq] = await repos.plans.createSubtasks(mother.id, [
        { title: 'FAQ', detail: '', assigneeId: 'kim' },
      ])
      repos.data.agents.delete('kim')

      await useCase.execute()

      expect(repos.data.tasks.get(faq!.id)).toMatchObject({
        status: 'failed',
        failureReason: 'O agente não está mais no squad.',
      })
      expect(planStatus()).toBe('running')
      // a mãe acompanha na próxima rodada
      await useCase.execute()
      expect(topTask(repos, plan.id, 1).status).toBe('failed')
    })

    it('lost guard while failing: stops quietly', async () => {
      await failedOnce()
      repos.data.agents.delete('iara')
      vi.spyOn(repos.plans, 'updateTask').mockResolvedValueOnce(false)

      await expect(useCase.execute()).resolves.toBeUndefined()
      expect(topTask(repos, plan.id, 1).status).toBe('distributing')
    })

    it('unexpected failure while failing: undone and reported', async () => {
      await failedOnce()
      repos.data.agents.delete('iara')
      vi.spyOn(repos.feed, 'createPost').mockRejectedValueOnce(
        new Error('feed caiu'),
      )

      await expect(useCase.execute()).rejects.toBeInstanceOf(PlanStepError)
      expect(topTask(repos, plan.id, 1).status).toBe('distributing')
    })
  })

  it('error in one plan does not stop the next', async () => {
    const next = await seedPlan(repos, { chatId: 'c3', slug: 'proximo' })
    vi.spyOn(repos.teams, 'findCapri').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute()).rejects.toThrow('banco caiu')

    expect(topTask(repos, plan.id, 1).status).toBe('pending')
    expect(topTask(repos, next.id, 1).status).toBe('distributing')
  })

  it('project without a computer: the plan waits, logged once per process', async () => {
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'completed',
    })
    const broken = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'c-p2',
      slug: 'sem-computador',
    })
    const next = await seedPlan(repos, { chatId: 'c3', slug: 'proximo' })

    const error = await useCase.execute().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(PlanWithoutRunnerError)
    expect(error).toMatchObject({ planId: broken.id })
    expect(topTask(repos, broken.id, 1).status).toBe('pending')
    expect(topTask(repos, next.id, 1).status).toBe('distributing')

    await expect(useCase.execute()).resolves.toBeUndefined()
    await expect(useCase.advance(broken.id)).resolves.toBeUndefined()
    expect(topTask(repos, broken.id, 1).status).toBe('pending')
  })

  it('errors in several plans are thrown together after the round', async () => {
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'completed',
    })
    for (const slug of ['a', 'b']) {
      await seedPlan(repos, { projectId: 'p2', chatId: `c-${slug}`, slug })
    }

    const error = await useCase.execute().catch((e: unknown) => e)

    // projeto sem computador: um aviso por plano
    expect(error).toBeInstanceOf(AggregateError)
    expect((error as AggregateError).errors).toHaveLength(2)
  })

  describe('advance(planId)', () => {
    it('steps one plan right away', async () => {
      await useCase.advance(plan.id)

      expect(topTask(repos, plan.id, 1).status).toBe('distributing')
    })

    it('unknown plan or a draft: nothing', async () => {
      const draft = await seedPlan(repos, {
        chatId: 'c2',
        slug: 'rascunho',
        status: 'awaiting_start',
      })

      await useCase.advance('nada')
      await useCase.advance(draft.id)

      expect(assigns()).toEqual([])
    })
  })
})

describe('PlanStepError', () => {
  it('names the plan and the task, with the cause', () => {
    const error = new PlanStepError('plan-1', 'task-1', 'algo')
    expect(error.message).toBe('plano plan-1, tarefa task-1: algo')
    expect(error.cause).toBe('algo')
  })
})
