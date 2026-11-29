import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'
import type { PlanRecord } from '@capricorn/database'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import {
  pauseOnExpiredApproval,
  seedPlan,
  seedPlanWorld,
  seedTaskRun,
  setTask,
  topTask,
} from '../../../../testing/plan-world.js'

let t: TestApp
let plan: PlanRecord

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme com `role`, um rascunho em `p1`; devolve o token. */
async function ana(role: Role, projectIds: string[] = []) {
  t = await buildTestApp()
  await seedPlanWorld(t.agents)
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  plan = await seedPlan(t.agents, { status: 'awaiting_start' })
  return (await seedSession(t.deps, { userId })).accessToken
}

const base = (projectId = 'p1') => `/companies/acme/projects/${projectId}/plans`

const post = (token: string, path: string) =>
  t.call({ method: 'POST', url: `${base()}/${plan.id}${path}`, token })

describe('plan routes', () => {
  it('GET lists the plans as the panel reads them', async () => {
    const token = await ana('member', ['p1'])

    const response = await t.call({ method: 'GET', url: base(), token })

    expect(response.statusCode).toBe(200)
    const [view] = response.json()
    expect(view).toMatchObject({
      id: plan.id,
      status: 'awaiting_start',
      branch: 'capricorn/plan-central-de-ajuda',
      worktreePath: '~/.capricorn/worktrees/p1/central-de-ajuda',
      fichaPath: 'docs/funcionalidades/central-de-ajuda.md',
      createdAt: plan.createdAt.toISOString(),
      startedAt: null,
      costUsd: 0,
    })
    expect(view.tasks.map((task: { kind: string }) => task.kind)).toEqual([
      'work',
      'verify',
      'document',
    ])
    expect(view.tasks[0]).toMatchObject({
      squad: { id: 'launches', name: 'Lançamentos' },
      queued: false,
      activity: null,
      pausedApproval: null,
      subtasks: [],
    })
    expect(view).toMatchObject({ working: 0, queued: 0 })
  })

  it('GET shows what each agent is doing now, in tasks and subtasks', async () => {
    const token = await ana('member', ['p1'])
    const work = topTask(t.agents, plan.id, 1)
    setTask(t.agents, work.id, { status: 'working', leaderId: 'iara' })
    const [sub] = await t.agents.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
    ])
    seedTaskRun(t.agents, work, {
      id: 'run-iara',
      agentId: 'iara',
      role: 'distribute',
      status: 'running',
    })
    seedTaskRun(t.agents, sub!, {
      id: 'run-kim',
      agentId: 'kim',
      role: 'work',
      status: 'queued',
    })
    await t.agents.runEvents.insertIgnoringDuplicate({
      id: 'tool-1',
      runId: 'run-iara',
      seq: 1,
      type: 'run.tool',
      payload: { summary: 'Rodando npm run build' },
    })

    const response = await t.call({ method: 'GET', url: base(), token })

    const [view] = response.json()
    expect(view).toMatchObject({ working: 1, queued: 1 })
    expect(view.tasks[0].activity).toStrictEqual({
      agentId: 'iara',
      agentName: 'Iara',
      state: 'working',
      summary: 'Rodando npm run build',
      at: expect.any(String),
    })
    expect(view.tasks[0].subtasks[0].activity).toMatchObject({
      agentId: 'kim',
      state: 'queued',
      summary: null,
    })
  })

  it('member outside the project → 404', async () => {
    const token = await ana('member', ['p2'])

    const response = await t.call({ method: 'GET', url: base(), token })

    expect(response.statusCode).toBe(404)
    expect((await post(token, '/start')).json()).toMatchObject({
      code: 'not_found',
    })
  })

  it('start, start again (409), cancel and cancel again (409)', async () => {
    const token = await ana('member', ['p1'])

    const started = await post(token, '/start')
    expect(started.statusCode).toBe(200)
    expect(started.json()).toMatchObject({
      status: 'running',
      startedAt: expect.any(String),
    })
    expect(started.json().tasks[0].threadId).toEqual(expect.any(String))

    const again = await post(token, '/start')
    expect(again.statusCode).toBe(409)
    expect(again.json()).toEqual({
      code: 'plan_not_awaiting_start',
      message: 'Este plano já começou ou foi substituído.',
    })

    const cancelled = await post(token, '/cancel')
    expect(cancelled.statusCode).toBe(200)
    expect(cancelled.json().status).toBe('cancelled')

    const twice = await post(token, '/cancel')
    expect(twice.statusCode).toBe(409)
    expect(twice.json()).toEqual({
      code: 'plan_finished',
      message: 'Este plano já terminou.',
    })
  })

  it('resume and retry: 409 when there is nothing to do, 200 when there is', async () => {
    const token = await ana('owner')
    await t.agents.plans.transitionPlan(plan.id, ['awaiting_start'], {
      status: 'paused',
    })
    const work = topTask(t.agents, plan.id, 1)
    const verify = topTask(t.agents, plan.id, 2)

    const notPaused = await post(token, `/tasks/${verify.id}/resume`)
    expect(notPaused.statusCode).toBe(409)
    expect(notPaused.json()).toEqual({
      code: 'task_not_paused',
      message: 'Esta tarefa não está pausada.',
    })
    const notFailed = await post(token, `/tasks/${verify.id}/retry`)
    expect(notFailed.statusCode).toBe(409)
    expect(notFailed.json()).toEqual({
      code: 'task_not_failed',
      message: 'Esta tarefa não falhou.',
    })

    setTask(t.agents, work.id, { leaderId: 'iara' })
    await pauseOnExpiredApproval(t.agents, work, {
      approvalId: 'ap-1',
      runId: 'run-old',
      agentId: 'iara',
      role: 'distribute',
    })
    const paused = await t.call({ method: 'GET', url: base(), token })
    expect(paused.json()[0].tasks[0].pausedApproval).toMatchObject({
      id: 'ap-1',
      summary: 'Iara pediu para rodar git push origin main',
    })
    const blocking = await t.call({
      method: 'GET',
      url: '/companies/acme/approvals',
      token,
    })
    expect(blocking.json().items[0]).toMatchObject({
      id: 'ap-1',
      state: 'expired_blocking',
      task: { planId: plan.id, taskId: work.id, n: 1, title: 'Tarefa 1' },
    })

    const resumed = await post(token, `/tasks/${work.id}/resume`)
    expect(resumed.statusCode).toBe(200)
    expect(resumed.json().tasks[0]).toMatchObject({
      status: 'distributing',
      queued: true,
      pausedApproval: null,
    })

    setTask(t.agents, verify.id, { status: 'failed', assigneeId: 'rui' })
    const retried = await post(token, `/tasks/${verify.id}/retry`)
    expect(retried.statusCode).toBe(200)
    expect(retried.json().tasks[1].status).toBe('working')
  })

  it('GET /teams shows waitingTasks per squad', async () => {
    const token = await ana('owner')
    setTask(t.agents, topTask(t.agents, plan.id, 1).id, {
      status: 'waiting_leader',
    })

    const response = await t.call({
      method: 'GET',
      url: '/companies/acme/teams',
      token,
    })

    expect(response.statusCode).toBe(200)
    const squads = response
      .json()
      .teams.flatMap(
        (team: { squads: { id: string; waitingTasks: number }[] }) =>
          team.squads.map((s) => [s.id, s.waitingTasks]),
      )
    expect(squads).toContainEqual(['launches', 1])
    expect(squads).toContainEqual(['core', 0])
  })
})
