import { describe, expect, it } from 'vitest'

import { RecordingAuditLog } from '@capricorn/auth/testing'
import {
  defineAbilityForPerson,
  type PersonContext,
  type Role,
} from '@capricorn/authz'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { SetPermissionCell } from './set-permission-cell.use-case.js'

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
  const audit = new RecordingAuditLog()
  const useCase = new SetPermissionCell({
    ...repos,
    audit,
    clock: { now: () => new Date() },
  })
  const run = (
    person: PersonContext,
    cell: {
      rank?: 'RECRUIT' | 'OPERATOR'
      action?: 'READ' | 'EDIT' | 'RUN_COMMAND' | 'PUSH'
      level?: 'allow' | 'ask' | 'deny'
      projectId?: string
    } = {},
  ) =>
    useCase.execute({
      ability: defineAbilityForPerson(person),
      person,
      companyId: 'acme',
      projectId: cell.projectId ?? 'p1',
      rank: cell.rank ?? 'RECRUIT',
      action: cell.action ?? 'EDIT',
      level: cell.level ?? 'allow',
    })
  return { repos, audit, run }
}

describe('SetPermissionCell', () => {
  it('Recruta × Editar em ✓: grava, devolve a matriz recalculada e audita', async () => {
    const { repos, audit, run } = await setup()

    const view = await run(personAs('admin'))

    expect(view.matrix.RECRUIT.EDIT).toBe('allow')
    expect(repos.data.rankRestrictions.get('p1')).toEqual([
      {
        rank: 'RECRUIT',
        allowedActions: ['EDIT'],
        deniedActions: [],
        approvalActions: [],
      },
    ])
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'u-ana',
        action: 'permission.matrix_changed',
        subjectType: 'Project',
        subjectId: 'p1',
        outcome: 'success',
        // Recruta × Editar não é do padrão do rank: antes valia `ask`
        metadata: { rank: 'RECRUIT', action: 'EDIT', from: 'ask', to: 'allow' },
      },
    ])
  })

  it('o nível anterior vai em `from`', async () => {
    const { audit, run } = await setup()
    await run(personAs('owner'), { level: 'ask' })

    const view = await run(personAs('owner'), { level: 'deny' })

    expect(view.matrix.RECRUIT.EDIT).toBe('deny')
    expect(audit.events.at(-1)?.metadata).toEqual({
      rank: 'RECRUIT',
      action: 'EDIT',
      from: 'ask',
      to: 'deny',
    })
  })

  it('de ✓ para — : `from` é allow', async () => {
    const { audit, run } = await setup()
    await run(personAs('owner'), { level: 'allow' })

    await run(personAs('owner'), { level: 'deny' })

    expect(audit.events.at(-1)?.metadata).toEqual({
      rank: 'RECRUIT',
      action: 'EDIT',
      from: 'allow',
      to: 'deny',
    })
  })

  it('de — para ✓: `from` é deny', async () => {
    const { audit, run } = await setup()
    await run(personAs('owner'), { level: 'deny' })

    await run(personAs('owner'), { level: 'allow' })

    expect(audit.events.at(-1)?.metadata).toEqual({
      rank: 'RECRUIT',
      action: 'EDIT',
      from: 'deny',
      to: 'allow',
    })
  })

  it('célula vazia gravada com o que o rank já faz: grava, mas não audita (nada mudou)', async () => {
    const { repos, audit, run } = await setup()

    await run(personAs('owner'), { action: 'READ', level: 'allow' })

    expect(repos.data.rankRestrictions.get('p1')?.[0]?.allowedActions).toEqual([
      'READ',
    ])
    expect(audit.events).toEqual([])
  })

  it('mesmo nível de antes: grava, mas não audita de novo', async () => {
    const { audit, run } = await setup()
    await run(personAs('owner'))

    await run(personAs('owner'))

    expect(audit.events).toHaveLength(1)
  })

  it('Membro → 403 forbidden, sem gravar nem auditar', async () => {
    const { repos, audit, run } = await setup()

    await expect(run(personAs('member', ['p1']))).rejects.toMatchObject({
      code: 'forbidden',
      message: 'Só Dono ou Admin mudam permissões.',
    })
    expect(repos.data.rankRestrictions.get('p1')).toBeUndefined()
    expect(audit.events).toEqual([])
  })

  it('projeto de outra empresa → 404 not_found, sem gravar', async () => {
    const { repos, audit, run } = await setup()

    await expect(
      run(personAs('owner'), { projectId: 'p-beta' }),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect(repos.data.rankRestrictions.get('p-beta')).toBeUndefined()
    expect(audit.events).toEqual([])
  })
})
