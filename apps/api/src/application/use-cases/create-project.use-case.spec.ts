import { beforeEach, describe, expect, it } from 'vitest'

import {
  type CloudCommand,
  DEFAULT_PROJECT_PERMISSIONS,
  type ProjectPermissions,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { Role } from '@capricorn/authz'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { ConflictError } from '../errors.js'
import { RunHub } from '../services/run-hub.js'
import { CreateProject } from './create-project.use-case.js'
import { RUNNER_OFFLINE_MESSAGE } from './create-runner-request.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let audit: RecordingAuditLog
let sent: CloudCommand[]
let useCase: CreateProject
let sequence: number

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  audit = new RecordingAuditLog()
  sent = []
  sequence = 0
  useCase = new CreateProject({
    ...repos,
    hub,
    audit,
    clock: { now: () => NOW },
    ids: { next: () => `id-${++sequence}` },
  })
  await repos.runners.upsert({
    id: 'runner-1',
    companyId: 'acme',
    userId: 'user-ana',
    sessionId: 'session-1',
    name: 'Mac da Ana',
    lastSeenAt: NOW,
    connectedAt: NOW,
  })
})

const online = () => hub.attach('runner-1', { send: (c) => sent.push(c) })

const create = (
  role: Role,
  open?: { path: string; permissions: ProjectPermissions },
) =>
  useCase.execute({
    ability: abilityOf(role),
    userId: 'user-ana',
    membershipId: 'm-ana',
    companyId: 'acme',
    name: 'Site',
    ...(open && { open }),
  })

const OPEN = { path: '/code/site', permissions: DEFAULT_PROJECT_PERMISSIONS }

describe('CreateProject (sem pasta, pelo CLI)', () => {
  it.each(['owner', 'admin'] as const)(
    '%s cria o projeto e entra como membro dele',
    async (role) => {
      const created = await create(role)

      expect(created).toEqual({
        id: 'id-1',
        name: 'Site',
        linkRequestId: null,
      })
      expect(repos.data.projects.get('id-1')).toEqual({
        id: 'id-1',
        companyId: 'acme',
        name: 'Site',
        createdAt: NOW,
      })
      expect(repos.data.projectMembers).toEqual([
        { projectId: 'id-1', membershipId: 'm-ana' },
      ])
      expect(repos.data.projectRunners.size).toBe(0)
      expect(sent).toEqual([])
    },
  )

  it('membro não cria projeto', async () => {
    const attempt = create('member')

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({
      code: 'forbidden',
      message: 'Só Dono ou Admin cria projetos.',
    })
    expect(repos.data.projects.size).toBe(0)
  })
})

describe('CreateProject (abrir pasta)', () => {
  it('grava projeto, membro, ligação e restrições; manda project.link e audita', async () => {
    online()

    const created = await create('owner', OPEN)

    expect(created).toEqual({ id: 'id-1', name: 'Site', linkRequestId: 'id-2' })
    expect(repos.data.projects.get('id-1')).toEqual({
      id: 'id-1',
      companyId: 'acme',
      name: 'Site',
      createdAt: NOW,
    })
    expect(repos.data.projectMembers).toEqual([
      { projectId: 'id-1', membershipId: 'm-ana' },
    ])
    expect(repos.data.projectRunners.get('id-1')).toEqual({
      projectId: 'id-1',
      runnerId: 'runner-1',
      path: '/code/site',
    })
    expect(repos.data.rankRestrictions.get('id-1')).toEqual([
      {
        rank: 'RECRUIT',
        allowedActions: ['READ'],
        deniedActions: ['EDIT', 'RUN_COMMAND', 'PUSH'],
        approvalActions: [],
      },
      {
        rank: 'OPERATOR',
        allowedActions: ['READ', 'EDIT'],
        deniedActions: ['PUSH'],
        approvalActions: ['RUN_COMMAND'],
      },
      {
        rank: 'SPECIALIST',
        allowedActions: ['READ', 'EDIT', 'RUN_COMMAND'],
        deniedActions: [],
        approvalActions: ['PUSH'],
      },
      {
        rank: 'ELITE',
        allowedActions: ['READ', 'EDIT', 'RUN_COMMAND', 'PUSH'],
        deniedActions: [],
        approvalActions: [],
      },
      {
        rank: 'LEGEND',
        allowedActions: ['READ', 'EDIT', 'RUN_COMMAND', 'PUSH'],
        deniedActions: [],
        approvalActions: [],
      },
    ])
    expect(repos.data.runnerRequests.get('id-2')).toMatchObject({
      runnerId: 'runner-1',
      userId: 'user-ana',
      companyId: 'acme',
      kind: 'link',
      status: 'pending',
      payload: { projectId: 'id-1', companyId: 'acme', path: '/code/site' },
    })
    expect(sent).toEqual([
      {
        id: 'id-2',
        type: 'project.link',
        payload: {
          type: 'project.link',
          requestId: 'id-2',
          projectId: 'id-1',
          companyId: 'acme',
          path: '/code/site',
        },
      },
    ])
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'project.opened',
        subjectType: 'Project',
        subjectId: 'id-1',
        outcome: 'success',
        metadata: { runnerId: 'runner-1', path: '/code/site' },
      },
    ])
  })

  it('o runner com outra empresa principal abre pasta nesta empresa (pessoa em várias empresas)', async () => {
    await repos.runners.upsert({
      id: 'runner-1',
      companyId: 'beta',
      userId: 'user-ana',
      sessionId: 'session-1',
      name: 'Mac da Ana',
      lastSeenAt: NOW,
      connectedAt: NOW,
    })
    online()

    const created = await create('admin', OPEN)

    expect(created).toEqual({ id: 'id-1', name: 'Site', linkRequestId: 'id-2' })
    expect(repos.data.projects.get('id-1')?.companyId).toBe('acme')
    expect(repos.data.projectRunners.get('id-1')?.runnerId).toBe('runner-1')
    expect(sent[0]?.payload).toMatchObject({ companyId: 'acme' })
  })

  it('a matriz escolhida vira as restrições de cada rank', async () => {
    online()
    const permissions: ProjectPermissions = {
      ...DEFAULT_PROJECT_PERMISSIONS,
      LEGEND: { READ: 'allow', EDIT: 'ask', RUN_COMMAND: 'deny', PUSH: 'ask' },
    }

    await create('admin', { path: '/code/site', permissions })

    expect(repos.data.rankRestrictions.get('id-1')).toContainEqual({
      rank: 'LEGEND',
      allowedActions: ['READ'],
      deniedActions: ['RUN_COMMAND'],
      approvalActions: ['EDIT', 'PUSH'],
    })
  })

  it('pasta já ligada neste runner: 409 project_exists com o projectId, sem projeto novo', async () => {
    online()
    await repos.projects.create({
      id: 'p-old',
      companyId: 'acme',
      name: 'Loja',
      createdAt: NOW,
    })
    await repos.projectRunners.upsertMany('runner-1', [
      { projectId: 'p-old', path: '/code/site' },
    ])

    const attempt = create('owner', OPEN)

    await expect(attempt).rejects.toEqual(
      new ConflictError(
        'project_exists',
        'Loja já está aberto. Ir para o projeto?',
        { projectId: 'p-old' },
      ),
    )
    await expect(attempt).rejects.toMatchObject({
      details: { projectId: 'p-old' },
    })
    expect([...repos.data.projects.keys()]).toEqual(['p-old'])
    expect(repos.data.runnerRequests.size).toBe(0)
    expect(sent).toEqual([])
    expect(audit.events).toEqual([])
  })

  it('ligação sem o projeto (sumiu agora): 409 com nome genérico', async () => {
    online()
    await repos.projectRunners.upsertMany('runner-1', [
      { projectId: 'p-gone', path: '/code/site' },
    ])

    await expect(create('owner', OPEN)).rejects.toEqual(
      new ConflictError(
        'project_exists',
        'Este projeto já está aberto. Ir para o projeto?',
        { projectId: 'p-gone' },
      ),
    )
  })

  it('a mesma pasta em outro runner não conta como aberta', async () => {
    online()
    await repos.projects.create({
      id: 'p-old',
      companyId: 'acme',
      name: 'Loja',
    })
    await repos.projectRunners.upsertMany('runner-2', [
      { projectId: 'p-old', path: '/code/site' },
    ])

    const created = await create('owner', OPEN)

    expect(created.id).toBe('id-1')
  })

  it('sem runner ligado: 409 runner_offline e nada gravado', async () => {
    await expect(create('owner', OPEN)).rejects.toEqual(
      new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE),
    )

    expect(repos.data.projects.size).toBe(0)
    expect(repos.data.projectRunners.size).toBe(0)
    expect(repos.data.runnerRequests.size).toBe(0)
    expect(audit.events).toEqual([])
  })

  it('o runner caiu antes do link: 409 runner_offline, o projeto fica sem computador', async () => {
    hub.attach('runner-1', {
      send: () => {
        throw new Error('socket fechado')
      },
    })

    await expect(create('owner', OPEN)).rejects.toEqual(
      new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE),
    )

    expect(repos.data.projects.has('id-1')).toBe(true)
    expect(repos.data.projectRunners.size).toBe(0)
    expect(repos.data.runnerRequests.get('id-2')).toMatchObject({
      status: 'failed',
      errorCode: 'runner_offline',
    })
    // o projeto existe: a abertura fica no histórico mesmo sem a ligação
    expect(audit.events.map((e) => e.action)).toEqual(['project.opened'])
  })

  it('Membro → 403 e nada gravado', async () => {
    online()

    await expect(create('member', OPEN)).rejects.toMatchObject({
      code: 'forbidden',
    })

    expect(repos.data.projects.size).toBe(0)
    expect(sent).toEqual([])
  })
})
