import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { defineAbilityForPerson, type Role } from '@capricorn/authz'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { CreateProject } from './create-project.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

function setup() {
  const repos = createInMemoryAgentRepositories()
  const useCase = new CreateProject({
    projects: repos.projects,
    clock: { now: () => NOW },
    ids: { next: () => 'project-1' },
  })
  return { repos, useCase }
}

const abilityOf = (role: Role) =>
  defineAbilityForPerson({
    kind: 'person',
    userId: 'u1',
    companyId: 'c1',
    role,
    projectIds: [],
  })

describe('CreateProject', () => {
  it.each(['owner', 'admin'] as const)(
    '%s cria o projeto na empresa',
    async (role) => {
      const { repos, useCase } = setup()

      const created = await useCase.execute({
        ability: abilityOf(role),
        companyId: 'c1',
        name: 'Site',
      })

      expect(created).toEqual({ id: 'project-1', name: 'Site' })
      expect(repos.data.projects.get('project-1')).toEqual({
        id: 'project-1',
        companyId: 'c1',
        name: 'Site',
        createdAt: NOW,
      })
    },
  )

  it('membro não cria projeto', async () => {
    const { repos, useCase } = setup()

    const attempt = useCase.execute({
      ability: abilityOf('member'),
      companyId: 'c1',
      name: 'Site',
    })

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'forbidden' })
    expect(repos.data.projects.size).toBe(0)
  })
})
