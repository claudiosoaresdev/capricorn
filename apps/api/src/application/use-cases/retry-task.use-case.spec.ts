import { beforeEach, describe, expect, it } from 'vitest'

import {
  MAX_REWORKS,
  MAX_TASK_ATTEMPTS,
  type TaskAssignCommand,
} from '@capricorn/agents'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { PlanRecord, TaskRecord } from '@capricorn/database'

import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import {
  planDeps,
  type PlanHub,
  planHub,
  seedPlan,
  seedPlanWorld,
  setTask,
  subtasksOf,
  topTask,
} from '../../testing/plan-world.js'
import { ConflictError } from '../errors.js'
import { reworksReason } from '../services/plan-machine.js'
import { agentGoneReason } from '../services/task-dispatch.js'
import { PLAN_FINISHED_MESSAGE, TASK_NOT_FAILED_MESSAGE } from './plan-view.js'
import { RetryTask } from './retry-task.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let hub: PlanHub
let useCase: RetryTask
let plan: PlanRecord

const input = (
  taskId: string,
  overrides: Partial<Parameters<RetryTask['execute']>[0]> = {},
) => ({
  ability: abilityOf('member', ['p1'], 'user-caio'),
  userId: 'user-caio',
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

const FAILED = {
  status: 'failed',
  attempts: MAX_TASK_ATTEMPTS - 1,
  failureReason: 'Terminou sem concluir a etapa.',
  sessionId: 'sess-1',
} as const

beforeEach(async () => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedPlanWorld(repos)
  hub = planHub()
  useCase = new RetryTask(planDeps(repos, { audit, hub }))
  plan = await seedPlan(repos, { status: 'failed' })
})

/** A tarefa 1 do squad Lançamentos (Iara lidera), com o que se pedir. */
function work(patch: Partial<TaskRecord> = {}): TaskRecord {
  const task = topTask(repos, plan.id, 1)
  setTask(repos, task.id, { leaderId: 'iara', ...patch })
  return topTask(repos, plan.id, 1)
}

async function children(
  mother: TaskRecord,
  statuses: TaskRecord['status'][],
): Promise<TaskRecord[]> {
  const created = await repos.plans.createSubtasks(
    mother.id,
    statuses.map((_, i) => ({
      title: `Sub ${i + 1}`,
      detail: '',
      assigneeId: i % 2 === 0 ? 'kim' : 'bia',
    })),
  )
  created.forEach((c, i) => setTask(repos, c.id, { status: statuses[i] }))
  return subtasksOf(repos, mother.id)
}

describe('RetryTask', () => {
  it('retry a failed subtask brings the plan back to running', async () => {
    const mother = work({ status: 'failed', failureReason: 'caiu' })
    const [kim, bia] = await children(mother, ['failed', 'done'])
    setTask(repos, kim!.id, { ...FAILED, failureReason: 'caiu' })

    const view = await useCase.execute(input(kim!.id))

    expect(subtasksOf(repos, mother.id)[0]).toMatchObject({
      status: 'working',
      attempts: 0,
      failureReason: null,
    })
    expect(subtasksOf(repos, mother.id)[1]!.id).toBe(bia!.id)
    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'working',
      failureReason: null,
    })
    expect(assigns()).toEqual([
      expect.objectContaining({
        taskId: kim!.id,
        role: 'work',
        agentId: 'kim',
        resumeSessionId: 'sess-1',
      }),
    ])
    expect(hub.sent).toHaveLength(1)
    expect(view.status).toBe('running')
    expect(repos.data.plans.get(plan.id)!.status).toBe('running')
    expect(audit.events).toContainEqual(
      expect.objectContaining({
        actorType: 'person',
        actorId: 'user-caio',
        action: 'task.retried',
        subjectType: 'Task',
        subjectId: kim!.id,
        metadata: { planId: plan.id },
      }),
    )
  })

  it('a failed subtask under a mother still following her children: only the subtask', async () => {
    const mother = work({ status: 'working' })
    const [kim] = await children(mother, ['failed'])

    await useCase.execute(input(kim!.id))

    expect(topTask(repos, plan.id, 1).status).toBe('working')
    expect(assigns().map((a) => a.taskId)).toEqual([kim!.id])
  })

  it('retrying one failed subtask retries its failed siblings of the round too, and the mother stays with them', async () => {
    const mother = work({ status: 'failed', failureReason: 'caiu' })
    const [first, second, done] = await children(mother, [
      'failed',
      'failed',
      'done',
    ])

    await useCase.execute(input(first!.id))

    expect(assigns().map((a) => a.taskId)).toEqual([first!.id, second!.id])
    expect(subtasksOf(repos, mother.id).map((s) => s.status)).toEqual([
      'working',
      'working',
      'done',
    ])
    // o passo seguinte não derruba a mãe de novo: nenhuma filha da rodada falhou
    expect(topTask(repos, plan.id, 1).status).toBe('working')
    expect(done!.status).toBe('done')
  })

  it('a subtask of an earlier round cannot be retried → 409 task_not_failed', async () => {
    const mother = work({ status: 'failed', failureReason: 'caiu' })
    const [old] = await children(mother, ['failed'])
    setTask(repos, mother.id, { reworks: 1 })

    await expect(useCase.execute(input(old!.id))).rejects.toEqual(
      new ConflictError('task_not_failed', TASK_NOT_FAILED_MESSAGE),
    )
    expect(assigns()).toEqual([])
  })

  it('a mother failed by her children retries every failed child of the round', async () => {
    const mother = work({ status: 'failed', failureReason: 'caiu' })
    const [first, second] = await children(mother, ['failed', 'failed'])

    await useCase.execute(input(mother.id))

    expect(assigns().map((a) => [a.taskId, a.agentId])).toEqual([
      [first!.id, 'kim'],
      [second!.id, 'bia'],
    ])
    expect(topTask(repos, plan.id, 1).status).toBe('working')
  })

  it('a mother without children in this round goes back to distributing with the leader of now', async () => {
    // a rodada 0 tem filhas, mas a reprova abriu a rodada 1 e a distribuição falhou
    const mother = work({ status: 'distributing' })
    await children(mother, ['done'])
    setTask(repos, mother.id, {
      ...FAILED,
      reworks: 1,
      reworkNote: 'Mais curto',
      leaderId: 'kim',
    })

    await useCase.execute(input(mother.id))

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'distributing',
      leaderId: 'iara',
      attempts: 0,
      failureReason: null,
    })
    const [assign] = assigns()
    // a sessão era da Kim: a Iara começa outra
    expect(assign).toMatchObject({
      role: 'distribute',
      agentId: 'iara',
      resumeSessionId: null,
    })
    expect(assign!.prompt).toContain('Orientação: Mais curto')
  })

  it('a mother whose children of the round are done goes back to reviewing', async () => {
    const mother = work({ status: 'reviewing' })
    await children(mother, ['done', 'done'])
    setTask(repos, mother.id, { ...FAILED, leaderId: 'kim' })

    await useCase.execute(input(mother.id))

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'reviewing',
      attempts: 0,
      failureReason: null,
    })
    // a revisão é de quem distribuiu, na sessão dela
    expect(assigns()).toEqual([
      expect.objectContaining({
        role: 'review',
        agentId: 'kim',
        resumeSessionId: 'sess-1',
      }),
    ])
  })

  it('failed at the rework limit opens a fresh round with the last note', async () => {
    const mother = work({ status: 'reviewing' })
    await children(mother, ['done'])
    // como a máquina deixa no teto: a nota da última reprova em `reworkNote`; o squad cresceu
    // desde que a tarefa era solo, então o líder distribui
    setTask(repos, mother.id, {
      ...FAILED,
      solo: true,
      reworks: MAX_REWORKS,
      outcome: 'rework',
      outcomeNote: 'Faltou o FAQ',
      reworkNote: 'Faltou o FAQ',
      failureReason: reworksReason(MAX_REWORKS + 1),
    })

    await useCase.execute(input(mother.id))

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'distributing',
      solo: false,
      reworks: MAX_REWORKS + 1,
      reworkNote: 'Faltou o FAQ',
      outcome: null,
      outcomeNote: null,
      failureReason: null,
    })
    const [assign] = assigns()
    // rodada nova: sessão nova
    expect(assign).toMatchObject({
      role: 'distribute',
      agentId: 'iara',
      resumeSessionId: null,
    })
    expect(assign!.prompt).toContain('Orientação: Faltou o FAQ')
  })

  it('a task of a squad of one at the rework limit (reproved by Verificar) gets a new solo subtask', async () => {
    // Conteúdo só tem a Vera (e ninguém que lidere agora): ela faz sozinha
    const mother = work({
      status: 'working',
      squadId: 'content',
      leaderId: 'vera',
    })
    await children(mother, ['done'])
    setTask(repos, mother.id, {
      status: 'failed',
      reworks: MAX_REWORKS,
      // a nota da reprova do Verificar, como a máquina deixa no teto
      reworkNote: 'Faltou o FAQ',
      outcome: 'done',
      failureReason: reworksReason(MAX_REWORKS + 1),
    })

    await useCase.execute(input(mother.id))

    expect(topTask(repos, plan.id, 1)).toMatchObject({
      status: 'working',
      solo: true,
      reworks: MAX_REWORKS + 1,
      reworkNote: 'Faltou o FAQ',
    })
    const subs = subtasksOf(repos, mother.id)
    expect(subs.map((s) => [s.round, s.assigneeId, s.title])).toEqual([
      [0, 'kim', 'Sub 1'],
      [MAX_REWORKS + 1, 'vera', 'Tarefa 1'],
    ])
    // o passo seguinte despacha a subtarefa nova, com a nota
    const [assign] = assigns()
    expect(assign).toMatchObject({
      taskId: subs[1]!.id,
      role: 'work',
      agentId: 'vera',
    })
    expect(assign!.prompt).toContain('Orientação: Faltou o FAQ')
  })

  it('without a leader now, the leader who had the task; a solo task without anyone → 409 agent_gone', async () => {
    const task = topTask(repos, plan.id, 1)
    // Conteúdo não tem quem lidere: fica quem já distribuía
    setTask(repos, task.id, { ...FAILED, squadId: 'content', leaderId: 'vera' })

    await useCase.execute(input(task.id))

    expect(assigns()).toEqual([
      expect.objectContaining({ role: 'distribute', agentId: 'vera' }),
    ])

    const solo = await seedPlan(repos, {
      chatId: 'chat-2',
      slug: 'solo',
      status: 'failed',
      tasks: [{ squadId: 'content' }],
    })
    const lone = topTask(repos, solo.id, 1)
    setTask(repos, lone.id, {
      status: 'failed',
      solo: true,
      leaderId: null,
      reworks: MAX_REWORKS,
      failureReason: reworksReason(MAX_REWORKS + 1),
    })
    await expect(
      useCase.execute(input(lone.id, { planId: solo.id })),
    ).rejects.toEqual(new ConflictError('agent_gone', agentGoneReason(null)))
    expect(topTask(repos, solo.id, 1).status).toBe('failed')
  })

  it('a mother failed with children still open goes back to following them', async () => {
    const mother = work({ status: 'failed', failureReason: 'caiu' })
    await children(mother, ['done', 'pending'])

    await useCase.execute(input(mother.id))

    expect(topTask(repos, plan.id, 1).status).toBe('working')
    // o passo seguinte despacha a filha pendente
    expect(assigns().map((a) => a.agentId)).toEqual(['bia'])
  })

  it('verify and document dispatch the same role again', async () => {
    work({ status: 'done' })
    const verify = topTask(repos, plan.id, 2)
    setTask(repos, verify.id, {
      ...FAILED,
      verifierId: 'rui',
      assigneeId: 'rui',
      outcome: 'rework',
    })

    await useCase.execute(input(verify.id))

    expect(topTask(repos, plan.id, 2)).toMatchObject({
      status: 'working',
      attempts: 0,
      outcome: null,
      failureReason: null,
    })
    expect(assigns()).toEqual([
      expect.objectContaining({ role: 'verify', agentId: 'rui' }),
    ])

    setTask(repos, verify.id, { status: 'done', currentRunId: null })
    const document = topTask(repos, plan.id, 3)
    setTask(repos, document.id, { ...FAILED, assigneeId: 'capri' })
    await repos.plans.transitionPlan(plan.id, ['running'], { status: 'failed' })

    await useCase.execute(input(document.id))

    expect(assigns().at(-1)).toMatchObject({
      role: 'document',
      agentId: 'capri',
      resumeSessionId: 'sess-1',
    })
  })

  it('retry a running task → 409 task_not_failed', async () => {
    const mother = work({ status: 'working' })

    await expect(useCase.execute(input(mother.id))).rejects.toEqual(
      new ConflictError('task_not_failed', TASK_NOT_FAILED_MESSAGE),
    )
    expect(assigns()).toEqual([])
  })

  it('two concurrent retries: one wins, the other 409', async () => {
    work({ status: 'done' })
    const verify = topTask(repos, plan.id, 2)
    setTask(repos, verify.id, { ...FAILED, assigneeId: 'rui' })

    const results = await Promise.allSettled([
      useCase.execute(input(verify.id)),
      useCase.execute(input(verify.id)),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    expect(
      (results.find((r) => r.status === 'rejected') as PromiseRejectedResult)
        .reason,
    ).toEqual(new ConflictError('task_not_failed', TASK_NOT_FAILED_MESSAGE))
    expect(assigns()).toHaveLength(1)
  })

  it('a cancelled plan → 409 plan_finished', async () => {
    const mother = work({ status: 'failed' })
    await repos.plans.transitionPlan(plan.id, ['failed'], {
      status: 'cancelled',
    })

    await expect(useCase.execute(input(mother.id))).rejects.toEqual(
      new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE),
    )
  })
})
