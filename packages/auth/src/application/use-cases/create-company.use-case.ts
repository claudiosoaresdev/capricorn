import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class CreateCompany {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    userId: string
    name: string
  }): Promise<{ companyId: string; membershipId: string }> {
    const companyId = this.deps.ids.next()
    const membershipId = this.deps.ids.next()
    await this.deps.companies.createWithOwnerAndCapri({
      company: {
        id: companyId,
        name: input.name,
        createdAt: this.deps.clock.now(),
      },
      ownerMembership: {
        id: membershipId,
        userId: input.userId,
        companyId,
        role: 'owner',
        projectIds: [],
      },
      capriAgentId: this.deps.ids.next(),
    })
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'company.created',
      subjectType: 'company',
      subjectId: companyId,
      outcome: 'success',
    })
    return { companyId, membershipId }
  }
}
