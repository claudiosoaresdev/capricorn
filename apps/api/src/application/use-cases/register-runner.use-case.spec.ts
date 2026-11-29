import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import {
  FakeClock,
  InMemoryMembershipRepository,
  InMemoryUserRepository,
  RecordingAuditLog,
  SequentialIds,
} from '@capricorn/auth/testing'
import type { Role } from '@capricorn/authz'

import { capriBriefFixture } from '../../testing/agent-brief.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { RegisterRunner, type RunnerHello } from './register-runner.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

function setup() {
  const repos = createInMemoryAgentRepositories()
  const memberships = new InMemoryMembershipRepository(
    new InMemoryUserRepository(),
  )
  const audit = new RecordingAuditLog()
  const clock = new FakeClock(NOW)
  const useCase = new RegisterRunner({
    ...repos,
    memberships,
    audit,
    clock,
    ids: new SequentialIds('runner'),
  })
  const member = (companyId: string, role: Role, userId = 'ana') =>
    memberships.create({
      id: `${userId}-${companyId}`,
      userId,
      companyId,
      role,
      projectIds: [],
    })
  const project = (id: string, companyId: string) =>
    repos.projects.create({ id, companyId, name: id })
  return { repos, audit, clock, useCase, member, project }
}

const hello = (projects: string[]): RunnerHello => ({
  type: 'runner.hello',
  runnerId: 'local-id',
  claudeLoggedIn: true,
  projects: projects.map((projectId) => ({
    projectId,
    path: `/code/${projectId}`,
  })),
})

const input = (projects: string[], sessionId = 'session-1') => ({
  userId: 'ana',
  sessionId,
  deviceName: 'Runner · mac',
  hello: hello(projects),
})

describe('RegisterRunner', () => {
  it('hello moves project to this runner', async () => {
    const { repos, useCase, member, project } = setup()
    await member('acme', 'owner')
    await project('p1', 'acme')
    await repos.projectRunners.upsertMany('runner-antigo', [
      { projectId: 'p1', path: '/velho' },
    ])

    const { runnerId } = await useCase.execute(input(['p1']))

    expect(await repos.projectRunners.findByProject('p1')).toEqual({
      projectId: 'p1',
      runnerId,
      path: '/code/p1',
    })
    expect(repos.data.runners.get(runnerId)).toEqual({
      id: runnerId,
      companyId: 'acme',
      userId: 'ana',
      sessionId: 'session-1',
      name: 'Runner · mac',
      lastSeenAt: NOW,
      connectedAt: NOW,
    })
  })

  it('hello ignores projects of companies where person is MEMBER', async () => {
    const { repos, audit, useCase, member, project } = setup()
    await member('acme', 'admin')
    await member('beta', 'member')
    await project('p-acme', 'acme')
    await project('p-acme-2', 'acme')
    await project('p-beta', 'beta')

    const { runnerId } = await useCase.execute(
      input(['p-beta', 'p-acme', 'sumiu', 'p-acme-2']),
    )

    expect(await repos.projectRunners.findByProject('p-acme')).toMatchObject({
      runnerId,
    })
    expect(await repos.projectRunners.findByProject('p-acme-2')).toMatchObject({
      runnerId,
    })
    expect(await repos.projectRunners.findByProject('p-beta')).toBeNull()
    expect(await repos.projectRunners.findByProject('sumiu')).toBeNull()
    expect(repos.data.runners.get(runnerId)?.companyId).toBe('acme')
    expect(audit.events).toEqual([
      {
        companyId: 'beta',
        actorType: 'person',
        actorId: 'ana',
        action: 'runner.project_ignored',
        subjectType: 'Project',
        subjectId: 'p-beta',
        outcome: 'denied',
        metadata: { runnerId, reason: 'not_owner_or_admin' },
      },
      {
        actorType: 'person',
        actorId: 'ana',
        action: 'runner.project_ignored',
        subjectType: 'Project',
        subjectId: 'sumiu',
        outcome: 'denied',
        metadata: { runnerId, reason: 'not_found' },
      },
    ])
  })

  it('projeto de empresa sem vínculo também é ignorado', async () => {
    const { repos, audit, useCase, member, project } = setup()
    await member('acme', 'owner')
    await project('p-outra', 'outra')

    await useCase.execute(input(['p-outra']))

    expect(await repos.projectRunners.findByProject('p-outra')).toBeNull()
    expect(audit.events[0]).toMatchObject({
      companyId: 'outra',
      metadata: { reason: 'not_owner_or_admin' },
    })
  })

  it('sem projeto liberado, o runner fica na primeira empresa da pessoa', async () => {
    const { repos, useCase, member } = setup()
    await member('acme', 'member')

    const { runnerId } = await useCase.execute(input([]))

    expect(repos.data.runners.get(runnerId)?.companyId).toBe('acme')
  })

  it('pessoa sem empresa não liga runner', async () => {
    const { repos, useCase } = setup()

    const attempt = useCase.execute(input([]))

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'forbidden' })
    expect(repos.data.runners.size).toBe(0)
  })

  it('reconectar a mesma sessão mantém o runner', async () => {
    const { useCase, member } = setup()
    await member('acme', 'owner')

    const first = await useCase.execute(input([]))
    const again = await useCase.execute(input([]))

    expect(again.runnerId).toBe(first.runnerId)
  })

  it('devolve os comandos pendentes do runner, do mais antigo ao mais novo', async () => {
    const { repos, useCase, member } = setup()
    await member('acme', 'owner')
    const { runnerId } = await useCase.execute(input([]))
    const cancel = (id: string, minute: number) =>
      repos.cloudCommands.enqueue({
        id,
        runnerId,
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: `run-${id}` },
        createdAt: new Date(NOW.getTime() + minute * 60_000),
      })
    await cancel('c2', 2)
    await cancel('c1', 1)
    await repos.cloudCommands.enqueue({
      id: 'quebrado',
      runnerId,
      type: 'run.cancel',
      payload: { type: 'run.cancel' },
    })
    await repos.cloudCommands.enqueue({
      id: 'de-outro',
      runnerId: 'outro',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'x' },
    })

    const pending = await useCase.pendingCommands(runnerId)

    expect(pending).toEqual([
      {
        id: 'c1',
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'run-c1' },
      },
      {
        id: 'c2',
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'run-c2' },
      },
    ])
  })

  it('comando que ficou na fila do runner antigo vai para o runner novo do projeto', async () => {
    const { repos, useCase, member, project } = setup()
    await member('acme', 'owner')
    await project('p1', 'acme')
    await project('p2', 'acme')
    const old = await useCase.execute(input(['p1', 'p2'], 'sessao-velha'))
    await repos.runs.create({
      id: 'run-p1',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: 'chat-1',
    })
    const enqueue = (id: string, payload: object) =>
      repos.cloudCommands.enqueue({
        id,
        runnerId: old.runnerId,
        type: (payload as { type: string }).type,
        payload: payload as never,
      })
    const chat = {
      type: 'chat.message',
      runId: 'run-p1',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: 'chat-1',
      text: 'oi',
      history: [],
      agent: capriBriefFixture('agent-1'),
      permissions: {
        READ: 'allow',
        EDIT: 'allow',
        RUN_COMMAND: 'allow',
        PUSH: 'allow',
        MERGE: 'allow',
      },
    }
    await enqueue('chat-p1', chat)
    await enqueue('cancel-p1', { type: 'run.cancel', runId: 'run-p1' })
    await enqueue('chat-p2', { ...chat, runId: 'run-p2', projectId: 'p2' })

    // relogin: sessão nova, só com o p1
    const fresh = await useCase.execute(input(['p1'], 'sessao-nova'))

    expect(fresh.runnerId).not.toBe(old.runnerId)
    expect(
      (await useCase.pendingCommands(fresh.runnerId)).map((c) => c.id),
    ).toEqual(['chat-p1', 'cancel-p1'])
    expect(
      (await useCase.pendingCommands(old.runnerId)).map((c) => c.id),
    ).toEqual(['chat-p2'])
  })

  it('task.assign e chat.message de execução já terminada não são reenviados: ficam confirmados', async () => {
    const { repos, useCase, member, project } = setup()
    await member('acme', 'owner')
    await project('p1', 'acme')
    const { runnerId } = await useCase.execute(input(['p1']))
    const run = async (
      id: string,
      status: 'completed' | 'failed' | 'cancelled' | null,
    ) => {
      await repos.runs.create({
        id,
        companyId: 'acme',
        projectId: 'p1',
        agentId: 'agent-1',
        chatId: 'chat-1',
      })
      if (status) await repos.runs.transition(id, ['queued'], { status })
    }
    await run('run-ok', 'completed')
    await run('run-falhou', 'failed')
    await run('run-cancelada', 'cancelled')
    await run('run-fila', null)
    const chat = (runId: string) => ({
      type: 'chat.message',
      runId,
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: 'chat-1',
      text: 'oi',
      history: [],
      agent: capriBriefFixture('agent-1'),
      permissions: {
        READ: 'allow',
        EDIT: 'allow',
        RUN_COMMAND: 'allow',
        PUSH: 'allow',
        MERGE: 'allow',
      },
    })
    const task = (runId: string) => ({
      type: 'task.assign',
      runId,
      projectId: 'p1',
      agentId: 'agent-1',
      planId: 'plan-1',
      taskId: 'task-1',
      threadId: 'thread-1',
      role: 'work',
      prompt: 'Faça',
      agent: capriBriefFixture('agent-1'),
      permissions: chat(runId).permissions,
      workspace: null,
      resumeSessionId: null,
      squadMembers: [],
    })
    const enqueue = (id: string, payload: object) =>
      repos.cloudCommands.enqueue({
        id,
        runnerId,
        type: (payload as { type: string }).type,
        payload: payload as never,
      })
    await enqueue('c-ok', chat('run-ok'))
    await enqueue('t-falhou', task('run-falhou'))
    await enqueue('t-cancelada', task('run-cancelada'))
    await enqueue('t-fila', task('run-fila'))
    await enqueue('c-sumiu', chat('run-sumiu'))
    await enqueue('cancel-ok', { type: 'run.cancel', runId: 'run-ok' })

    expect((await useCase.pendingCommands(runnerId)).map((c) => c.id)).toEqual([
      't-fila',
      'c-sumiu',
      'cancel-ok',
    ])
    // os que não voltam ficaram confirmados: a próxima conexão nem lê de novo
    expect(
      (await repos.cloudCommands.listPending(runnerId)).map((c) => c.id),
    ).toEqual(['t-fila', 'c-sumiu', 'cancel-ok'])
  })

  it('disconnect marca quando o runner foi visto', async () => {
    const { repos, clock, useCase, member } = setup()
    await member('acme', 'owner')
    const { runnerId } = await useCase.execute(input([]))
    clock.advance(60_000)

    await useCase.disconnect(runnerId)

    expect(repos.data.runners.get(runnerId)).toMatchObject({
      lastSeenAt: new Date(NOW.getTime() + 60_000),
      connectedAt: NOW,
    })
  })
})
