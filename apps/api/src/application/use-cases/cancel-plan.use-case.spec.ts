import { beforeEach, describe, expect, it } from 'vitest'

import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { PlanRecord } from '@capricorn/database'

import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import {
  PLAN_NOW,
  planDeps,
  type PlanHub,
  planHub,
  seedPlan,
  seedPlanWorld,
  seedTaskRun,
  setTask,
  subtasksOf,
  topTask,
} from '../../testing/plan-world.js'
import { ConflictError } from '../errors.js'
import { systemPostText } from '../services/feed-posts.js'
import { CancelPlan } from './cancel-plan.use-case.js'
import { PLAN_FINISHED_MESSAGE } from './plan-view.js'
import { ProcessDueApprovals } from './process-due-approvals.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let hub: PlanHub
let deps: ReturnType<typeof planDeps>
let useCase: CancelPlan
let plan: PlanRecord

const input = (
  overrides: Partial<Parameters<CancelPlan['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  planId: plan.id,
  ...overrides,
})

const commands = (type: string) =>
  [...repos.data.commands.values()].filter((c) => c.type === type)
const generalPosts = () => {
  const general = [...repos.data.feedThreads.values()].find(
    (t) => t.generalOf === 'p1',
  )
  return repos.data.feedPosts.filter((p) => p.threadId === general?.id)
}

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedPlanWorld(repos)
  hub = planHub()
  deps = planDeps(repos, { audit, hub })
  useCase = new CancelPlan(deps)
  plan = await seedPlan(repos, {
    tasks: [{ squadId: 'launches' }, { squadId: 'content' }],
  })
})

/** Tarefa 1 com a Kim trabalhando (execução rodando) e a 2 já entregue. */
function midPlan() {
  const work = topTask(repos, plan.id, 1)
  setTask(repos, work.id, { status: 'working', leaderId: 'iara' })
  setTask(repos, topTask(repos, plan.id, 2).id, { status: 'done' })
  return work
}

describe('CancelPlan', () => {
  it('cancels the open tasks and the plan, stops the runs, posts in the Geral and audits', async () => {
    const work = midPlan()
    const [kim, bia] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
      { title: 'Anúncio', detail: '', assigneeId: 'bia' },
    ])
    setTask(repos, kim!.id, { status: 'working' })
    seedTaskRun(repos, kim!, {
      id: 'run-kim',
      agentId: 'kim',
      role: 'work',
      status: 'running',
    })
    setTask(repos, bia!.id, { status: 'failed' })

    const view = await useCase.execute(input())

    expect(repos.data.plans.get(plan.id)).toMatchObject({
      status: 'cancelled',
      finishedAt: PLAN_NOW,
      cancelledByUserId: 'user-ana',
    })
    expect(
      [...repos.data.tasks.values()]
        .filter((t) => t.planId === plan.id)
        .map((t) => [t.parentId === null ? t.n : `${t.n}'`, t.status]),
    ).toEqual(
      expect.arrayContaining([
        [1, 'cancelled'],
        [2, 'done'],
        [3, 'cancelled'],
        [4, 'cancelled'],
        ["1'", 'cancelled'],
        ["2'", 'failed'],
      ]),
    )
    expect(commands('run.cancel').map((c) => c.payload)).toEqual([
      { type: 'run.cancel', runId: 'run-kim' },
    ])
    expect(hub.sent.map((s) => [s.runnerId, s.command.type])).toEqual([
      ['runner-1', 'run.cancel'],
    ])
    expect(generalPosts().map((p) => [p.type, p.authorKind, p.text])).toEqual([
      ['system', 'system', systemPostText.planCancelled('Ana')],
    ])
    expect(view.status).toBe('cancelled')
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        actorType: 'person',
        actorId: 'user-ana',
        action: 'plan.cancelled',
        subjectType: 'Plan',
        subjectId: plan.id,
        metadata: { projectId: 'p1', slug: 'central-de-ajuda', runs: 1 },
      }),
    )
  })

  it('cancel with a run waiting Sua vez cancels the run and no dispatch happens after', async () => {
    const work = midPlan()
    const [kim] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
    ])
    setTask(repos, kim!.id, { status: 'working' })
    seedTaskRun(repos, kim!, {
      id: 'run-kim',
      agentId: 'kim',
      role: 'work',
      status: 'running',
    })
    await repos.approvals.create({
      id: 'ap-kim',
      companyId: 'acme',
      projectId: 'p1',
      type: 'permission',
      requestedByAgentId: 'kim',
      runId: 'run-kim',
      payload: {
        requestKey: 'k1',
        action: 'PUSH',
        toolName: 'Bash',
        command: 'git push',
        path: null,
        runId: 'run-kim',
      },
      optional: false,
      createdAt: PLAN_NOW,
      expiresAt: new Date(PLAN_NOW.getTime() + 86_400_000),
    })

    await useCase.execute(input())
    // o runner para a execução e avisa
    await repos.runs.transition('run-kim', ['running'], {
      status: 'cancelled',
    })
    await deps.advancePlans.execute()
    // alguém aprova depois (a janela de desfazer já passou): só registra
    await repos.approvals.transition('ap-kim', ['pending'], {
      status: 'approved',
      decidedByUserId: 'user-ana',
      decidedAt: PLAN_NOW,
      undoUntil: new Date(PLAN_NOW.getTime() - 1),
    })
    await new ProcessDueApprovals({ ...deps, random: () => 0 }).execute()

    expect(commands('task.assign')).toEqual([])
    expect(commands('approval.resolved')).toEqual([])
    expect(repos.data.approvals.get('ap-kim')!.status).toBe('executed')
    expect(subtasksOf(repos, work.id)[0]!.status).toBe('cancelled')
    expect(repos.data.plans.get(plan.id)!.status).toBe('cancelled')
  })

  it('a subtask the leader created between the read and the transaction is cancelled too, and its run stopped', async () => {
    const work = midPlan()
    const late = new CancelPlan({
      ...deps,
      users: {
        // o líder grava as subtarefas (e uma já despachada) depois da leitura do plano
        findById: async (id) => {
          const [sub] = await repos.plans.createSubtasks(work.id, [
            { title: 'Tarde', detail: '', assigneeId: 'kim' },
          ])
          setTask(repos, sub!.id, { status: 'working' })
          seedTaskRun(repos, sub!, {
            id: 'run-tarde',
            agentId: 'kim',
            role: 'work',
            status: 'queued',
          })
          return deps.users.findById(id)
        },
      },
    })

    await late.execute(input())

    expect(subtasksOf(repos, work.id).map((s) => s.status)).toEqual([
      'cancelled',
    ])
    expect(commands('run.cancel').map((c) => c.payload)).toEqual([
      { type: 'run.cancel', runId: 'run-tarde' },
    ])
  })

  it('cancel twice → 409 plan_finished; a finished plan too', async () => {
    await useCase.execute(input())
    await expect(useCase.execute(input())).rejects.toEqual(
      new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE),
    )

    for (const status of ['completed', 'replaced'] as const) {
      const other = await seedPlan(repos, {
        chatId: `chat-${status}`,
        slug: status,
        status,
      })
      await expect(
        useCase.execute(input({ planId: other.id })),
      ).rejects.toEqual(
        new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE),
      )
    }
  })

  it('two concurrent cancels: one wins, one 409, one post', async () => {
    const results = await Promise.allSettled([
      useCase.execute(input()),
      useCase.execute(input()),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    expect(generalPosts()).toHaveLength(1)
  })

  it('a draft can be cancelled; nothing runs', async () => {
    const draft = await seedPlan(repos, {
      chatId: 'chat-2',
      slug: 'rascunho',
      status: 'awaiting_start',
    })

    const view = await useCase.execute(input({ planId: draft.id }))

    expect(view.status).toBe('cancelled')
    expect(view.tasks.every((t) => t.status === 'cancelled')).toBe(true)
    expect(commands('run.cancel')).toEqual([])
  })

  it('runner offline: the run.cancel waits in the queue; without a computer, no command', async () => {
    const work = midPlan()
    seedTaskRun(repos, work, {
      id: 'run-iara',
      agentId: 'iara',
      role: 'review',
      status: 'queued',
    })
    hub.online = false

    await useCase.execute(input())

    expect(commands('run.cancel')).toHaveLength(1)
    expect(hub.sent).toEqual([])

    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
    })
    const task = topTask(repos, other.id, 1)
    setTask(repos, task.id, { status: 'distributing' })
    seedTaskRun(repos, task, {
      id: 'run-p2',
      agentId: 'iara',
      role: 'distribute',
      status: 'running',
    })
    await useCase.execute(input({ projectId: 'p2', planId: other.id }))
    expect(commands('run.cancel')).toHaveLength(1)
    expect(repos.data.plans.get(other.id)!.status).toBe('cancelled')
  })

  it('the post names the person by id when the name is gone', async () => {
    await useCase.execute(
      input({
        ability: abilityOf('member', ['p1'], 'user-x'),
        userId: 'user-x',
      }),
    )

    expect(generalPosts()[0]!.text).toBe(systemPostText.planCancelled('user-x'))
  })
})
