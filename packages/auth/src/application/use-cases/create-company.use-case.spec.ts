import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { CreateCompany } from './create-company.use-case.ts'

describe('CreateCompany', () => {
  it('cria Company, Membership owner e Capri', async () => {
    const deps = createInMemoryAuthDeps()
    const calls: unknown[] = []
    const original = deps.companies.createWithOwnerAndCapri.bind(deps.companies)
    deps.companies.createWithOwnerAndCapri = (input) => {
      calls.push(input)
      return original(input)
    }

    const result = await new CreateCompany(deps).execute({
      userId: 'user-1',
      name: 'Acme',
    })

    expect(calls).toEqual([
      {
        company: {
          id: result.companyId,
          name: 'Acme',
          createdAt: deps.clock.now(),
        },
        ownerMembership: {
          id: result.membershipId,
          userId: 'user-1',
          companyId: result.companyId,
          role: 'owner',
          projectIds: [],
        },
        capriAgentId: expect.any(String),
      },
    ])
    expect(deps.companies.items.get(result.companyId)?.name).toBe('Acme')
    expect(
      await deps.memberships.findByUserAndCompany('user-1', result.companyId),
    ).toMatchObject({ id: result.membershipId, role: 'owner' })
    expect(deps.companies.capriAgentIds.get(result.companyId)).toBeTruthy()
  })

  it('audita company.created', async () => {
    const deps = createInMemoryAuthDeps()

    const { companyId } = await new CreateCompany(deps).execute({
      userId: 'user-1',
      name: 'Acme',
    })

    expect(deps.audit.events).toEqual([
      expect.objectContaining({
        companyId,
        action: 'company.created',
        actorType: 'person',
        actorId: 'user-1',
        subjectType: 'company',
        subjectId: companyId,
        outcome: 'success',
      }),
    ])
  })
})
