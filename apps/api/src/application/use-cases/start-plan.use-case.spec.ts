import { beforeEach, describe, expect, it } from 'vitest'

import type { TaskAssignCommand } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { PersonAbility } from '@capricorn/authz'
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
  topTask,
} from '../../testing/plan-world.js'
import { ConflictError } from '../errors.js'
import { systemPostText } from '../services/feed-posts.js'
import {
  PLAN_NOT_AWAITING_START_MESSAGE,
  PLAN_NOT_FOUND_MESSAGE,
  PROJECT_NOT_FOUND_MESSAGE,
  RUN_PLANS_FORBIDDEN_MESSAGE,
} from './plan-view.js'
import { StartPlan } from './start-plan.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let hub: PlanHub
let useCase: StartPlan
let plan: PlanRecord

const input = (
  overrides: Partial<Parameters<StartPlan['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  planId: plan.id,
  ...overrides,
})

const threads = () => [...repos.data.feedThreads.values()]
const postsIn = (threadId: string) =>
  repos.data.feedPosts.filter((p) => p.threadId === threadId)

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedPlanWorld(repos)
  hub = planHub()
  useCase = new StartPlan(planDeps(repos, { audit, hub }))
  plan = await seedPlan(repos, {
    status: 'awaiting_start',
    tasks: [{ squadId: 'launches' }, { squadId: 'content', dependsOn: [1] }],
  })
})

describe('StartPlan', () => {
  it('starts the draft: a thread per top task, the posts, the audit and the first step', async () => {
    const view = await useCase.execute(input())

    expect(repos.data.plans.get(plan.id)).toMatchObject({
      status: 'running',
      startedByUserId: 'user-ana',
      startedAt: PLAN_NOW,
    })
    const general = threads().find((t) => t.generalOf === 'p1')!
    expect(
      postsIn(general.id).map((p) => [p.type, p.authorKind, p.text]),
    ).toEqual([
      ['system', 'system', systemPostText.planStarted('Central de ajuda', 4)],
    ])
    for (const n of [1, 2, 3, 4]) {
      const task = topTask(repos, plan.id, n)
      const thread = threads().find((t) => t.taskId === task.id)!
      expect(postsIn(thread.id)[0]).toMatchObject({
        type: 'system',
        authorKind: 'system',
        text: systemPostText.taskCreated(task.acceptance),
      })
    }
    // o primeiro passo na hora: a tarefa 1 com a Iara distribuindo
    const assigns = [...repos.data.commands.values()]
      .filter((c) => c.type === 'task.assign')
      .map((c) => c.payload as TaskAssignCommand['payload'])
    expect(assigns.map((a) => [a.role, a.agentId])).toEqual([
      ['distribute', 'iara'],
    ])
    expect(hub.sent).toHaveLength(1)
    expect(view).toMatchObject({ id: plan.id, status: 'running' })
    expect(view.tasks[0]).toMatchObject({
      status: 'distributing',
      queued: true,
    })
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        companyId: 'acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'plan.started',
        subjectType: 'Plan',
        subjectId: plan.id,
        outcome: 'success',
        metadata: { projectId: 'p1', slug: 'central-de-ajuda' },
      }),
    )
  })

  it('two concurrent starts → one 200 and one 409 with one set of threads', async () => {
    const results = await Promise.allSettled([
      useCase.execute(input()),
      useCase.execute(input()),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    const rejected = results.find((r) => r.status === 'rejected')!
    expect(rejected.reason).toEqual(
      new ConflictError(
        'plan_not_awaiting_start',
        PLAN_NOT_AWAITING_START_MESSAGE,
      ),
    )
    // a Geral e uma thread por tarefa de cima (4), uma vez só
    expect(threads()).toHaveLength(5)
    expect(repos.data.feedPosts).toHaveLength(5 + 1)
    expect(
      audit.events.filter((e) => e.action === 'plan.started'),
    ).toHaveLength(1)
  })

  it('start on a replaced draft → 409 plan_not_awaiting_start', async () => {
    // a Capri propôs de novo no mesmo chat: o rascunho antigo vira `replaced`
    await seedPlan(repos, { slug: 'outro', status: 'awaiting_start' })

    await expect(useCase.execute(input())).rejects.toEqual(
      new ConflictError(
        'plan_not_awaiting_start',
        PLAN_NOT_AWAITING_START_MESSAGE,
      ),
    )
    expect(threads()).toEqual([])
    expect(repos.data.plans.get(plan.id)!.status).toBe('replaced')
  })

  it('a plan already started in a project without a computer → 409 plan_not_awaiting_start, not project_without_runner', async () => {
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
      status: 'running',
    })

    await expect(
      useCase.execute(input({ projectId: 'p2', planId: other.id })),
    ).rejects.toEqual(
      new ConflictError(
        'plan_not_awaiting_start',
        PLAN_NOT_AWAITING_START_MESSAGE,
      ),
    )
  })

  it('member of the project can start, member outside → 404', async () => {
    const outsider = abilityOf('member', ['p2'], 'user-duda')
    await expect(
      useCase.execute(input({ ability: outsider, userId: 'user-duda' })),
    ).rejects.toEqual(new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE))

    const member = abilityOf('member', ['p1'], 'user-caio')
    const view = await useCase.execute(
      input({ ability: member, userId: 'user-caio' }),
    )
    expect(view.status).toBe('running')
    expect(repos.data.plans.get(plan.id)!.startedByUserId).toBe('user-caio')
  })

  it('reads the project but cannot approve in it → 403', async () => {
    const readOnly = {
      can: (action: string) => action === 'read',
      cannot: (action: string) => action !== 'read',
    } as unknown as PersonAbility

    await expect(useCase.execute(input({ ability: readOnly }))).rejects.toEqual(
      new AuthError('forbidden', RUN_PLANS_FORBIDDEN_MESSAGE),
    )
  })

  it('plan of another project, or unknown → 404', async () => {
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
      status: 'awaiting_start',
    })

    for (const planId of [other.id, 'nada']) {
      await expect(useCase.execute(input({ planId }))).rejects.toEqual(
        new AuthError('not_found', PLAN_NOT_FOUND_MESSAGE),
      )
    }
  })

  it('project without a computer → 409 project_without_runner, nothing starts', async () => {
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
      status: 'awaiting_start',
    })

    await expect(
      useCase.execute(input({ projectId: 'p2', planId: other.id })),
    ).rejects.toMatchObject({ code: 'project_without_runner' })
    expect(repos.data.plans.get(other.id)!.status).toBe('awaiting_start')
    expect(threads()).toEqual([])
  })

  it('a first step that fails does not undo the start (the sweeper tries again)', async () => {
    const deps = planDeps(repos, { audit, hub })
    const failing = new StartPlan({
      ...deps,
      advancePlans: {
        advance: () => Promise.reject(new Error('runner caiu')),
      },
    })

    const view = await failing.execute(input())

    expect(view.status).toBe('running')
    expect(view.tasks[0]!.status).toBe('pending')
    // o erro vai para o log
    expect(deps.log.errors).toEqual([
      [
        `plano ${plan.id}: o passo depois da ação falhou`,
        new Error('runner caiu'),
      ],
    ])
  })
})
