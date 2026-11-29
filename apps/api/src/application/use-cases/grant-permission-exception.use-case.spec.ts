import { describe, expect, it } from 'vitest'

import { RecordingAuditLog } from '@capricorn/auth/testing'
import {
  defineAbilityForPerson,
  type PersonContext,
  type Role,
} from '@capricorn/authz'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { GrantPermissionException } from './grant-permission-exception.use-case.js'

const NOW = new Date('2026-11-29T12:00:00Z')

const personAs = (role: Role, projectIds: string[] = []): PersonContext => ({
  kind: 'person',
  userId: 'u-ana',
  companyId: 'acme',
  role,
  projectIds,
})

async function setup() {
  const repos = createInMemoryAgentRepositories()
  await seedAgentWorld(repos)
  seedAgent(repos, { id: 'agent-1', name: 'Capri', rank: 'operator' })
  const audit = new RecordingAuditLog()
  const useCase = new GrantPermissionException({
    ...repos,
    audit,
    clock: { now: () => NOW },
  })
  const run = (
    person: PersonContext,
    input: {
      agentId?: string
      projectId?: string
      action?: 'EDIT' | 'PUSH'
    } = {},
  ) =>
    useCase.execute({
      ability: defineAbilityForPerson(person),
      person,
      companyId: 'acme',
      projectId: input.projectId ?? 'p1',
      agentId: input.agentId ?? 'agent-1',
      action: input.action ?? 'PUSH',
    })
  return { repos, audit, run }
}

describe('GrantPermissionException', () => {
  it('grava a exceção no rank de hoje do agente, por quem deu, e audita', async () => {
    const { repos, audit, run } = await setup()

    const { id } = await run(personAs('admin'))

    expect(
      await repos.permissionExceptions.listActive('agent-1', 'p1'),
    ).toEqual([
      {
        id,
        agentId: 'agent-1',
        projectId: 'p1',
        action: 'PUSH',
        grantedById: 'u-ana',
        grantedAtRank: 'OPERATOR',
        createdAt: NOW,
      },
    ])
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'u-ana',
        action: 'permission.exception_granted',
        subjectType: 'PermissionException',
        subjectId: id,
        outcome: 'success',
        metadata: {
          projectId: 'p1',
          agentId: 'agent-1',
          action: 'PUSH',
          source: 'manual',
        },
      },
    ])
  })

  it('Membro → 403 forbidden, sem gravar', async () => {
    const { repos, audit, run } = await setup()

    await expect(run(personAs('member', ['p1']))).rejects.toMatchObject({
      code: 'forbidden',
      message: 'Só Dono ou Admin dão exceções.',
    })
    expect(repos.data.permissionExceptions).toEqual([])
    expect(audit.events).toEqual([])
  })

  it('projeto de outra empresa → 404 not_found', async () => {
    const { repos, run } = await setup()

    await expect(
      run(personAs('owner'), { projectId: 'p-beta' }),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect(repos.data.permissionExceptions).toEqual([])
  })

  it('agente inexistente ou de outra empresa → 404 Agente não encontrado.', async () => {
    const { repos, run } = await setup()

    for (const agentId of ['nope', 'agent-beta']) {
      await expect(run(personAs('owner'), { agentId })).rejects.toMatchObject({
        code: 'not_found',
        message: 'Agente não encontrado.',
      })
    }
    expect(repos.data.permissionExceptions).toEqual([])
  })

  it('já há uma ativa igual → 409 exception_exists; outra ação passa', async () => {
    const { repos, audit, run } = await setup()
    await run(personAs('owner'))

    await expect(run(personAs('owner'))).rejects.toMatchObject({
      code: 'exception_exists',
      message: 'Este agente já tem essa exceção neste projeto.',
    })
    await run(personAs('owner'), { action: 'EDIT' })

    expect(repos.data.permissionExceptions).toHaveLength(2)
    expect(audit.events).toHaveLength(2)
  })

  it('a igual revogada não impede dar de novo', async () => {
    const { repos, run } = await setup()
    const { id } = await run(personAs('owner'))
    await repos.permissionExceptions.revoke(id, 'p1', 'u-ana', 'manual', NOW)

    await run(personAs('owner'))

    expect(
      await repos.permissionExceptions.listActive('agent-1', 'p1'),
    ).toHaveLength(1)
  })

  it('a caída (concedida num rank acima do de hoje) não impede: é revogada como rank_dropped e a nova entra', async () => {
    const { repos, run } = await setup()
    await repos.permissionExceptions.create({
      id: 'e-fallen',
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'PUSH',
      grantedById: 'u-bruno',
      grantedAtRank: 'ELITE',
      createdAt: new Date('2026-11-20T10:00:00Z'),
    })

    const { id } = await run(personAs('owner'))

    const active = await repos.permissionExceptions.listActive('agent-1', 'p1')
    expect(active.map((e) => [e.id, e.grantedAtRank])).toEqual([
      [id, 'OPERATOR'],
    ])
    const revoked = repos.data.permissionExceptions.find(
      (e) => e.id === 'e-fallen',
    )
    expect(revoked).toMatchObject({
      revokedById: 'u-ana',
      revokedReason: 'rank_dropped',
      revokedAt: NOW,
    })
  })

  it('com uma válida e uma caída da mesma ação → 409 e a caída fica como estava', async () => {
    const { repos, run } = await setup()
    await run(personAs('owner'))
    await repos.permissionExceptions.create({
      id: 'e-fallen',
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'PUSH',
      grantedById: 'u-bruno',
      grantedAtRank: 'ELITE',
      createdAt: new Date('2026-11-20T10:00:00Z'),
    })

    await expect(run(personAs('owner'))).rejects.toMatchObject({
      code: 'exception_exists',
    })
    expect(
      repos.data.permissionExceptions.find((e) => e.id === 'e-fallen')
        ?.revokedAt,
    ).toBeNull()
  })
})
