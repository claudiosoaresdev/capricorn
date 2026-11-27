import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'

import { abilityOf } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { CreateRole } from './create-role.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

const input = {
  title: 'Analista de SEO',
  sector: 'marketing' as const,
  summary: 'Faz o site aparecer na busca.',
  responsibilities: ['Audita o site', 'Sugere palavras-chave'],
  tools: ['Read', 'WebFetch'],
  starterSkills: [],
  canLeadSquad: false,
}

function setup() {
  const repos = createInMemoryAgentRepositories()
  const useCase = new CreateRole({
    agentRoles: repos.agentRoles,
    clock: { now: () => NOW },
    ids: { next: () => 'role-1' },
  })
  return { repos, useCase }
}

describe('CreateRole', () => {
  it.each(['owner', 'admin'] as const)(
    '%s cria a função da empresa',
    async (role) => {
      const { repos, useCase } = setup()

      const created = await useCase.execute({
        ability: abilityOf(role),
        companyId: 'acme',
        userId: 'u1',
        role: input,
      })

      expect(created).toEqual({
        id: 'role-1',
        ...input,
        hireable: true,
        origin: 'company',
      })
      expect(repos.data.agentRoles.get('role-1')).toEqual({
        id: 'role-1',
        companyId: 'acme',
        ...input,
        createdByUserId: 'u1',
        createdAt: NOW,
      })
    },
  )

  it('membro não cria função', async () => {
    const { repos, useCase } = setup()

    const attempt = useCase.execute({
      ability: abilityOf('member'),
      companyId: 'acme',
      userId: 'u1',
      role: input,
    })

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({
      code: 'forbidden',
      message: 'Só Dono e Admin contratam agentes.',
    })
    expect(repos.data.agentRoles.size).toBe(0)
  })

  it('junta os espaços de dentro do título antes de gravar', async () => {
    const { repos, useCase } = setup()

    const created = await useCase.execute({
      ability: abilityOf('owner'),
      companyId: 'acme',
      userId: 'u1',
      role: { ...input, title: '  Analista   de  SEO ' },
    })

    expect(created.title).toBe('Analista de SEO')
    expect(repos.data.agentRoles.get('role-1')?.title).toBe('Analista de SEO')
  })
})
