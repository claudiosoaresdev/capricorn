import { beforeEach, describe, expect, it } from 'vitest'

import type { TaskAssignCommand } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { PlanRecord } from '@capricorn/database'

import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import {
  pauseOnExpiredApproval,
  PLAN_NOW,
  planDeps,
  type PlanHub,
  planHub,
  seedPlan,
  seedPlanWorld,
  setTask,
  subtasksOf,
  topTask,
} from '../../testing/plan-world.js'
import { seedSpend } from '../../testing/spending-world.js'
import { ConflictError, PaymentRequiredError } from '../errors.js'
import { agentGoneReason } from '../services/task-dispatch.js'
import { ListApprovals } from './list-approvals.use-case.js'
import {
  PLAN_FINISHED_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
  TASK_NOT_PAUSED_MESSAGE,
} from './plan-view.js'
import { ResumeTask } from './resume-task.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let hub: PlanHub
let deps: ReturnType<typeof planDeps>
let useCase: ResumeTask
let plan: PlanRecord

const input = (
  taskId: string,
  overrides: Partial<Parameters<ResumeTask['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  planId: plan.id,
  taskId,
  ...overrides,
})

const assigns = () =>
  [...repos.data.commands.values()]
    .filter((c) => c.type === 'task.assign')
    .map((c) => c.payload as TaskAssignCommand['payload'])

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedPlanWorld(repos)
  hub = planHub()
  deps = planDeps(repos, { audit, hub })
  useCase = new ResumeTask(deps)
  plan = await seedPlan(repos, { status: 'paused' })
})

/** A tarefa 1 pausada com a distribuição da Iara pendente (sessão `sess-1`). */
async function pausedDistribution() {
  const work = topTask(repos, plan.id, 1)
  setTask(repos, work.id, { leaderId: 'iara', reworkNote: 'Mais curto' })
  await pauseOnExpiredApproval(repos, work, {
    approvalId: 'ap-1',
    runId: 'run-old',
    agentId: 'iara',
    role: 'distribute',
    sessionId: 'sess-1',
  })
  return work
}

describe('ResumeTask', () => {
  it('resume dispatches with resumeSessionId and the expired approval leaves the queue', async () => {
    const work = await pausedDistribution()
    const approvals = new ListApprovals({
      ...deps,
      memberships: { listByCompany: async () => [] },
      clock: { now: () => PLAN_NOW },
    })
    const queue = () =>
      approvals.execute({
        person: {
          kind: 'person',
          userId: 'user-ana',
          companyId: 'acme',
          role: 'owner',
          projectIds: [],
        },
        ability: abilityOf('owner'),
        companyId: 'acme',
      })
    expect((await queue()).items[0]).toMatchObject({
      id: 'ap-1',
      state: 'expired_blocking',
    })

    const view = await useCase.execute(input(work.id))

    const task = topTask(repos, plan.id, 1)
    expect(task).toMatchObject({
      status: 'distributing',
      pendingRole: null,
      pausedApprovalId: null,
    })
    expect(task.currentRunId).not.toBe('run-old')
    expect(repos.data.runs.get(task.currentRunId!)).toMatchObject({
      status: 'queued',
      taskRole: 'distribute',
      agentId: 'iara',
    })
    const [assign] = assigns()
    expect(assign).toMatchObject({
      runId: task.currentRunId,
      role: 'distribute',
      agentId: 'iara',
      resumeSessionId: 'sess-1',
    })
    expect(assign!.prompt).toContain('Orientação: Mais curto')
    expect(assign!.prompt).toContain(
      'O pedido anterior expirou sem decisão. Peça de novo o que precisar.',
    )
    expect(hub.sent).toHaveLength(1)
    expect(view.status).toBe('running')
    const after = await queue()
    expect(after.items[0]).not.toHaveProperty('state')
    expect(after.pendingCount).toBe(0)
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        actorType: 'person',
        actorId: 'user-ana',
        action: 'task.resumed',
        subjectType: 'Task',
        subjectId: work.id,
        metadata: { planId: plan.id, approvalIds: ['ap-1'] },
      }),
    )
  })

  it('a mother that only shows the pause resumes her paused subtasks', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, {
      leaderId: 'kim',
      solo: true,
      reworkNote: 'Revise o título',
      status: 'paused_no_approval',
    })
    const [kim, bia] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
      { title: 'Anúncio', detail: '', assigneeId: 'bia' },
    ])
    await pauseOnExpiredApproval(repos, kim!, {
      approvalId: 'ap-kim',
      runId: 'run-kim',
      agentId: 'kim',
      role: 'work',
    })
    setTask(repos, bia!.id, { status: 'working' })

    await useCase.execute(input(work.id))

    expect(topTask(repos, plan.id, 1).status).toBe('working')
    expect(subtasksOf(repos, work.id).map((s) => s.status)).toEqual([
      'working',
      'working',
    ])
    const [assign] = assigns()
    expect(assign).toMatchObject({
      taskId: kim!.id,
      role: 'work',
      agentId: 'kim',
      // sem sessão guardada: começa outra
      resumeSessionId: null,
    })
    // a mãe faz sozinha: a orientação da reprova vai para a subtarefa
    expect(assign!.prompt).toContain('Orientação: Revise o título')
  })

  it('a paused subtask can be resumed by its own id', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, { leaderId: 'iara', status: 'paused_no_approval' })
    const [kim] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
    ])
    await pauseOnExpiredApproval(repos, kim!, {
      approvalId: 'ap-kim',
      runId: 'run-kim',
      agentId: 'kim',
      role: 'work',
    })

    await useCase.execute(input(kim!.id))

    expect(subtasksOf(repos, work.id)[0]!.status).toBe('working')
    expect(assigns()[0]!.prompt).not.toContain('Orientação')
    // a mãe volta a acompanhar as filhas no passo seguinte
    expect(topTask(repos, plan.id, 1).status).toBe('working')
  })

  it('resume on a running task → 409 task_not_paused', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, { status: 'working' })
    const conflict = new ConflictError(
      'task_not_paused',
      TASK_NOT_PAUSED_MESSAGE,
    )

    await expect(useCase.execute(input(work.id))).rejects.toEqual(conflict)
    // mãe pausada só mostrando, sem filha pausada nesta rodada: nada a retomar
    setTask(repos, work.id, { status: 'paused_no_approval' })
    await expect(useCase.execute(input(work.id))).rejects.toEqual(conflict)
    expect(assigns()).toEqual([])
  })

  it('two concurrent resumes: one wins, the other 409, one run', async () => {
    const work = await pausedDistribution()

    const results = await Promise.allSettled([
      useCase.execute(input(work.id)),
      useCase.execute(input(work.id)),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    expect(
      (results.find((r) => r.status === 'rejected') as PromiseRejectedResult)
        .reason,
    ).toEqual(new ConflictError('task_not_paused', TASK_NOT_PAUSED_MESSAGE))
    expect(assigns()).toHaveLength(1)
  })

  it('a task that took a run in the meantime → 409, nothing written', async () => {
    const work = await pausedDistribution()
    setTask(repos, work.id, { currentRunId: 'run-outra' })

    await expect(useCase.execute(input(work.id))).rejects.toEqual(
      new ConflictError('task_not_paused', TASK_NOT_PAUSED_MESSAGE),
    )
    expect(topTask(repos, plan.id, 1).status).toBe('paused_no_approval')
    expect([...repos.data.runs.keys()]).toEqual(['run-old'])
  })

  it('a finished plan → 409 plan_finished; unknown task → 404', async () => {
    const work = await pausedDistribution()

    await expect(useCase.execute(input('nada'))).rejects.toEqual(
      new AuthError('not_found', TASK_NOT_FOUND_MESSAGE),
    )
    await repos.plans.transitionPlan(plan.id, ['paused'], {
      status: 'cancelled',
    })
    await expect(useCase.execute(input(work.id))).rejects.toEqual(
      new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE),
    )
  })

  it('squad without credit → 402, the task stays paused', async () => {
    const work = await pausedDistribution()
    await repos.spending.setLimit({
      companyId: 'acme',
      squadId: 'launches',
      amountUsd: 1,
      userId: 'u1',
      now: PLAN_NOW,
    })
    seedSpend(repos, { usd: 1, squadId: 'launches' })

    await expect(useCase.execute(input(work.id))).rejects.toBeInstanceOf(
      PaymentRequiredError,
    )
    expect(topTask(repos, plan.id, 1).status).toBe('paused_no_approval')
  })

  it('the agent of the step is gone → 409 agent_gone', async () => {
    const work = await pausedDistribution()
    setTask(repos, work.id, { leaderId: 'quem-saiu' })

    await expect(useCase.execute(input(work.id))).rejects.toEqual(
      new ConflictError('agent_gone', agentGoneReason(null)),
    )
    setTask(repos, work.id, { leaderId: null })
    await expect(useCase.execute(input(work.id))).rejects.toEqual(
      new ConflictError('agent_gone', agentGoneReason(null)),
    )
    expect(assigns()).toEqual([])
  })

  it('project without a computer → 409 project_without_runner', async () => {
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
      status: 'paused',
    })
    const work = topTask(repos, other.id, 1)
    setTask(repos, work.id, { leaderId: 'iara' })
    await pauseOnExpiredApproval(repos, work, {
      approvalId: 'ap-2',
      runId: 'run-2',
      agentId: 'iara',
      role: 'distribute',
      projectId: 'p2',
    })

    await expect(
      useCase.execute(input(work.id, { projectId: 'p2', planId: other.id })),
    ).rejects.toMatchObject({ code: 'project_without_runner' })
  })
})
