import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  minutesFrom,
  NOW,
  seedAgentWorld,
  seedUser,
} from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaPermissionExceptionRepositories } from './prisma-permission-exception.repository.ts'

const prisma = createTestPrisma()
const { permissionExceptions } =
  createPrismaPermissionExceptionRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>

const grant = (overrides = {}) => ({
  id: 'ex-1',
  agentId: world.agentId,
  projectId: world.projectId,
  action: 'PUSH' as const,
  grantedById: world.userId,
  grantedAtRank: 'OPERATOR' as const,
  createdAt: NOW,
  ...overrides,
})

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  await prisma.agent.update({
    where: { id: world.agentId },
    data: { rank: 'SPECIALIST' },
  })
})
afterAll(() => prisma.$disconnect())

describe('permission exceptions', () => {
  it('create + listActive: devolve as ativas do agente no projeto, sem a revogada', async () => {
    await permissionExceptions.create(grant())
    await permissionExceptions.create(grant({ id: 'ex-2', action: 'MERGE' }))
    await permissionExceptions.revoke(
      'ex-2',
      world.projectId,
      'u',
      'manual',
      NOW,
    )

    expect(
      await permissionExceptions.listActive(world.agentId, world.projectId),
    ).toStrictEqual([
      {
        id: 'ex-1',
        agentId: world.agentId,
        projectId: world.projectId,
        action: 'PUSH',
        grantedById: world.userId,
        grantedAtRank: 'OPERATOR',
        createdAt: NOW,
      },
    ])
    expect(await permissionExceptions.listActive('nada', 'nada')).toStrictEqual(
      [],
    )
  })

  it('listActiveForProject: traz nome e rank do agente e quem concedeu, só as ativas', async () => {
    await permissionExceptions.create(grant())
    await permissionExceptions.create(grant({ id: 'ex-2', action: 'MERGE' }))
    await permissionExceptions.revoke(
      'ex-2',
      world.projectId,
      'u',
      'manual',
      NOW,
    )

    expect(
      await permissionExceptions.listActiveForProject(world.projectId),
    ).toStrictEqual([
      {
        id: 'ex-1',
        agentId: world.agentId,
        projectId: world.projectId,
        action: 'PUSH',
        grantedById: world.userId,
        grantedAtRank: 'OPERATOR',
        createdAt: NOW,
        agentName: 'Zé',
        agentRank: 'SPECIALIST',
        grantedByName: 'Ana',
      },
    ])
  })

  it('listRevokedForProject: só as revogadas a partir de `since`, com o motivo', async () => {
    await permissionExceptions.create(grant())
    await permissionExceptions.create(grant({ id: 'ex-2', action: 'MERGE' }))
    await permissionExceptions.create(grant({ id: 'ex-3', action: 'EDIT' }))
    await permissionExceptions.revoke(
      'ex-1',
      world.projectId,
      'u',
      'manual',
      minutesFrom(NOW, -60),
    )
    await permissionExceptions.revoke(
      'ex-2',
      world.projectId,
      'u',
      'manual',
      NOW,
    )

    const revoked = await permissionExceptions.listRevokedForProject(
      world.projectId,
      minutesFrom(NOW, -10),
    )

    expect(revoked).toHaveLength(1)
    expect(revoked[0]).toMatchObject({
      id: 'ex-2',
      action: 'MERGE',
      agentName: 'Zé',
      agentRank: 'SPECIALIST',
      grantedByName: 'Ana',
      revokedAt: NOW,
      revokedById: 'u',
      revokedReason: 'manual',
    })
  })

  it('grantedByName cai no id quando a pessoa não existe mais', async () => {
    await permissionExceptions.create(grant({ grantedById: 'fantasma' }))

    const [view] = await permissionExceptions.listActiveForProject(
      world.projectId,
    )

    expect(view?.grantedByName).toBe('fantasma')

    await permissionExceptions.revoke(
      'ex-1',
      world.projectId,
      'u',
      'manual',
      NOW,
    )
    const [revoked] = await permissionExceptions.listRevokedForProject(
      world.projectId,
      NOW,
    )
    expect(revoked?.grantedByName).toBe('fantasma')
  })

  it('revoke só vale uma vez e só dentro do projeto', async () => {
    await seedUser(prisma, { id: 'u2', email: 'u2@exemplo.com', name: 'U2' })
    await permissionExceptions.create(grant())

    expect(
      await permissionExceptions.revoke(
        'ex-1',
        'outro-projeto',
        'u2',
        'manual',
        NOW,
      ),
    ).toBe(false)
    expect(
      await permissionExceptions.revoke(
        'ex-1',
        world.projectId,
        'u2',
        'manual',
        NOW,
      ),
    ).toBe(true)
    expect(
      await permissionExceptions.revoke(
        'ex-1',
        world.projectId,
        'u2',
        'manual',
        NOW,
      ),
    ).toBe(false)
    expect(
      await permissionExceptions.listActive(world.agentId, world.projectId),
    ).toStrictEqual([])
  })
})
