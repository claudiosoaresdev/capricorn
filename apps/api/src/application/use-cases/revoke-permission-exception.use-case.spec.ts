import { expect, it } from 'vitest'

import { RecordingAuditLog } from '@capricorn/auth/testing'
import { defineAbilityForPerson, type PersonContext } from '@capricorn/authz'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { RevokePermissionException } from './revoke-permission-exception.use-case.js'

const person: PersonContext = {
  kind: 'person',
  userId: 'u-ana',
  companyId: 'acme',
  role: 'owner',
  projectIds: [],
}

it('outra pessoa revoga entre a leitura e a gravação → 409 exception_already_revoked', async () => {
  const repos = createInMemoryAgentRepositories()
  await seedAgentWorld(repos)
  seedAgent(repos, { id: 'agent-1', name: 'Capri', rank: 'operator' })
  await repos.permissionExceptions.create({
    id: 'e1',
    agentId: 'agent-1',
    projectId: 'p1',
    action: 'EDIT',
    grantedById: 'u-ana',
    grantedAtRank: 'OPERATOR',
  })
  const audit = new RecordingAuditLog()
  const useCase = new RevokePermissionException({
    ...repos,
    permissionExceptions: {
      ...repos.permissionExceptions,
      revoke: async () => false,
    },
    audit,
    clock: { now: () => new Date() },
  })

  await expect(
    useCase.execute({
      ability: defineAbilityForPerson(person),
      person,
      companyId: 'acme',
      projectId: 'p1',
      exceptionId: 'e1',
    }),
  ).rejects.toMatchObject({ code: 'exception_already_revoked' })
  expect(audit.events).toEqual([])
})
