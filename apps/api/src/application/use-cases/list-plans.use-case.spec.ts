import { beforeEach, describe, expect, it } from 'vitest'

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
  seedPlan,
  seedPlanWorld,
  seedTaskRun,
  setTask,
  topTask,
} from '../../testing/plan-world.js'
import { ListPlans } from './list-plans.use-case.js'
import { PROJECT_NOT_FOUND_MESSAGE } from './plan-view.js'

let repos: InMemoryAgentRepositories
let useCase: ListPlans
let plan: PlanRecord

const input = (
  overrides: Partial<Parameters<ListPlans['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  ...overrides,
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  await seedPlanWorld(repos)
  useCase = new ListPlans(planDeps(repos, { audit: new RecordingAuditLog() }))
  plan = await seedPlan(repos, { tasks: [{ squadId: 'launches' }] })
})

describe('ListPlans', () => {
  it('lists the plans of the project, newest first, with the tasks as the panel reads them', async () => {
    const older = await seedPlan(repos, {
      chatId: 'chat-velho',
      slug: 'velho',
      status: 'completed',
    })
    repos.data.plans.get(older.id)!.createdAt = new Date(0)

    const [view, old] = await useCase.execute(input())

    expect(old!.id).toBe(older.id)
    expect(view).toStrictEqual({
      id: plan.id,
      chatId: 'chat-capri',
      proposedByRunId: 'run-capri',
      title: 'Central de ajuda',
      summary: 'Uma central de ajuda no site.',
      slug: 'central-de-ajuda',
      branch: 'capricorn/plan-central-de-ajuda',
      worktreePath: '~/.capricorn/worktrees/p1/central-de-ajuda',
      status: 'running',
      estimateUsd: 5,
      estimateMinutes: 30,
      costUsd: 0,
      working: 0,
      queued: 0,
      createdAt: plan.createdAt.toISOString(),
      startedAt: null,
      finishedAt: null,
      fichaPath: 'docs/funcionalidades/central-de-ajuda.md',
      tasks: [
        expect.objectContaining({ n: 1, kind: 'work', title: 'Tarefa 1' }),
        expect.objectContaining({ n: 2, kind: 'verify', squad: null }),
        expect.objectContaining({ n: 3, kind: 'document' }),
      ],
    })
    expect(view!.tasks[0]).toStrictEqual({
      id: topTask(repos, plan.id, 1).id,
      n: 1,
      kind: 'work',
      title: 'Tarefa 1',
      acceptance: 'Aceite 1',
      status: 'pending',
      squad: { id: 'launches', name: 'Lançamentos' },
      dependsOn: [],
      leader: null,
      assignee: null,
      verifier: null,
      attempts: 0,
      reworks: 0,
      failureReason: null,
      queued: false,
      activity: null,
      pausedApproval: null,
      threadId: null,
      subtasks: [],
    })
  })

  it('GET plans shows what each agent is doing now and counts working and queued', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, { status: 'working', leaderId: 'iara' })
    const [kim, bia, gone] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
      { title: 'Anúncio', detail: '', assigneeId: 'bia' },
      { title: 'Saiu', detail: '', assigneeId: 'quem-saiu' },
    ])
    seedTaskRun(repos, kim!, {
      id: 'run-kim',
      agentId: 'kim',
      role: 'work',
      status: 'queued',
    })
    seedTaskRun(repos, bia!, {
      id: 'run-bia',
      agentId: 'bia',
      role: 'work',
      status: 'running',
    })
    // rodando, sem evento ainda: o início da execução
    seedTaskRun(repos, gone!, {
      id: 'run-gone',
      agentId: 'quem-saiu',
      role: 'work',
      status: 'running',
    })
    // a mãe: começou, nenhuma ferramenta ainda
    seedTaskRun(repos, work, {
      id: 'run-iara',
      agentId: 'iara',
      role: 'distribute',
      status: 'running',
    })
    const at = (minute: number) =>
      new Date(PLAN_NOW.getTime() + minute * 60_000)
    const event = (
      id: string,
      runId: string,
      seq: number,
      type: string,
      payload: Record<string, unknown> = {},
    ) =>
      repos.runEvents.insertIgnoringDuplicate({
        id,
        runId,
        seq,
        type,
        payload: { type, runId, seq, ...payload },
        createdAt: at(seq),
      })
    await event('i0', 'run-iara', 0, 'run.started')
    await event('b0', 'run-bia', 0, 'run.started')
    await event('b1', 'run-bia', 1, 'run.tool', {
      name: 'Read',
      summary: 'Lendo app/page.tsx',
    })
    await event('b2', 'run-bia', 2, 'run.tool', {
      name: 'Bash',
      summary: 'Rodando npm run build',
    })
    // o texto depois da ferramenta não apaga o que ela está fazendo
    await event('b3', 'run-bia', 3, 'run.delta', { text: 'Pronto' })
    // a execução atual terminou: nada ao vivo
    seedTaskRun(repos, topTask(repos, plan.id, 3), {
      id: 'run-doc',
      agentId: 'capri',
      role: 'document',
      status: 'completed',
    })

    const [view] = await useCase.execute(input())

    const [top, , document] = view!.tasks
    expect(top!.activity).toStrictEqual({
      agentId: 'iara',
      agentName: 'Iara',
      state: 'working',
      summary: null,
      at: at(0).toISOString(),
    })
    expect(top!.subtasks.map((s) => s.activity)).toStrictEqual([
      {
        agentId: 'kim',
        agentName: 'Kim',
        state: 'queued',
        summary: null,
        at: PLAN_NOW.toISOString(),
      },
      {
        agentId: 'bia',
        agentName: 'Bia',
        state: 'working',
        summary: 'Rodando npm run build',
        at: at(2).toISOString(),
      },
      {
        agentId: 'quem-saiu',
        agentName: 'Agente',
        state: 'working',
        summary: null,
        at: PLAN_NOW.toISOString(),
      },
    ])
    expect(document!.activity).toBeNull()
    expect(view).toMatchObject({ working: 3, queued: 1 })
  })

  it('GET plans marks queued runs', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, { status: 'working', leaderId: 'iara' })
    const [first, second] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'kim' },
      { title: 'Anúncio', detail: '', assigneeId: 'bia' },
    ])
    setTask(repos, first!.id, { status: 'working' })
    seedTaskRun(repos, first!, {
      id: 'run-kim',
      agentId: 'kim',
      role: 'work',
      status: 'queued',
    })
    setTask(repos, second!.id, { status: 'working' })
    seedTaskRun(repos, second!, {
      id: 'run-bia',
      agentId: 'bia',
      role: 'work',
      status: 'running',
    })

    const [view] = await useCase.execute(input())

    const subtasks = view!.tasks[0]!.subtasks
    expect(subtasks.map((s) => [s.title, s.queued])).toEqual([
      ['Texto', true],
      ['Anúncio', false],
    ])
    expect(subtasks[0]).toMatchObject({
      kind: 'subtask',
      squad: { id: 'launches', name: 'Lançamentos' },
      assignee: {
        id: 'kim',
        name: 'Kim',
        rank: 'elite',
        iconFace: 3,
        iconScheme: 'b',
      },
      subtasks: [],
    })
    expect(view!.tasks[0]!.leader).toMatchObject({ id: 'iara', name: 'Iara' })
  })

  it('shows only the subtasks of the current round, the thread of the top task and the cost of every run', async () => {
    const work = topTask(repos, plan.id, 1)
    await repos.plans.createSubtasks(work.id, [
      { title: 'Rodada 0', detail: '', assigneeId: 'kim' },
    ])
    setTask(repos, work.id, { reworks: 1, status: 'working' })
    const [current] = await repos.plans.createSubtasks(work.id, [
      { title: 'Rodada 1', detail: '', assigneeId: 'kim' },
    ])
    const thread = await repos.feed.createTaskThread('acme', 'p1', work.id)
    seedTaskRun(repos, current!, {
      id: 'run-1',
      agentId: 'kim',
      role: 'work',
      status: 'completed',
    })
    await repos.runs.update('run-1', { costUsd: 0.25 })
    seedTaskRun(repos, work, {
      id: 'run-2',
      agentId: 'iara',
      role: 'distribute',
      status: 'completed',
    })
    await repos.runs.update('run-2', { costUsd: 0.5 })

    const [view] = await useCase.execute(input())

    expect(view!.costUsd).toBe(0.75)
    expect(view!.tasks[0]!.threadId).toBe(thread.id)
    expect(view!.tasks[0]!.subtasks.map((s) => [s.title, s.threadId])).toEqual([
      ['Rodada 1', thread.id],
    ])
  })

  it('a task paused without approval shows the request that expired', async () => {
    const work = topTask(repos, plan.id, 1)
    setTask(repos, work.id, { leaderId: 'iara' })
    await pauseOnExpiredApproval(repos, work, {
      approvalId: 'ap-1',
      runId: 'run-1',
      agentId: 'iara',
      role: 'distribute',
    })
    // quem pediu não está em squad nenhum: o nome genérico
    await pauseOnExpiredApproval(repos, topTask(repos, plan.id, 3), {
      approvalId: 'ap-2',
      runId: 'run-2',
      agentId: 'agent-1',
      role: 'document',
    })
    const verify = topTask(repos, plan.id, 2)
    // pedido que sumiu: nada a mostrar
    setTask(repos, verify.id, {
      status: 'paused_no_approval',
      pausedApprovalId: 'nada',
      verifierId: 'quem-saiu',
    })

    const [view] = await useCase.execute(input())

    expect(view!.tasks[0]!.pausedApproval).toStrictEqual({
      id: 'ap-1',
      summary: 'Iara pediu para rodar git push origin main',
      expiredAt: new Date(PLAN_NOW.getTime() - 3_600_000).toISOString(),
    })
    expect(view!.tasks[1]).toMatchObject({
      pausedApproval: null,
      verifier: null,
    })
    expect(view!.tasks[2]!.pausedApproval?.summary).toBe(
      'Agente pediu para rodar git push origin main',
    )
  })

  it('the Capri shows as the agent of Documentar; dates in ISO', async () => {
    const document = topTask(repos, plan.id, 3)
    setTask(repos, document.id, { status: 'done', assigneeId: 'capri' })
    const started = new Date('2026-11-29T10:00:00Z')
    await repos.plans.transitionPlan(plan.id, ['running'], {
      status: 'completed',
      startedAt: started,
      finishedAt: PLAN_NOW,
    })

    const [view] = await useCase.execute(input())

    expect(view).toMatchObject({
      startedAt: started.toISOString(),
      finishedAt: PLAN_NOW.toISOString(),
    })
    expect(view!.tasks[2]!.assignee).toStrictEqual({
      id: 'capri',
      name: 'Capri',
      rank: 'legend',
      iconFace: 9,
      iconScheme: 'a',
    })
  })

  it('member of the project lists; member outside, or a project of another company → 404', async () => {
    const member = abilityOf('member', ['p1'], 'user-caio')
    expect(
      await useCase.execute(input({ ability: member, userId: 'user-caio' })),
    ).toHaveLength(1)

    const outsider = abilityOf('member', ['p2'], 'user-duda')
    await expect(
      useCase.execute(input({ ability: outsider, userId: 'user-duda' })),
    ).rejects.toEqual(new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE))
    await expect(
      useCase.execute(input({ projectId: 'p-beta' })),
    ).rejects.toEqual(new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE))
    await expect(useCase.execute(input({ projectId: 'nada' }))).rejects.toEqual(
      new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE),
    )
  })

  it('a company without the Capri: Documentar shows nobody', async () => {
    repos.data.agents.delete('capri')
    setTask(repos, topTask(repos, plan.id, 3).id, { assigneeId: 'capri' })

    const [view] = await useCase.execute(input())

    expect(view!.tasks[2]!.assignee).toBeNull()
  })
})
