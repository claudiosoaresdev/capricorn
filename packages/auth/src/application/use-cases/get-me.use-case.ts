import type { Role } from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface MeCompany {
  companyId: string
  name: string
  role: Role
  projectIds: string[]
}

export interface Me {
  user: { id: string; name: string; email: string; emailVerified: boolean }
  companies: MeCompany[]
  twoFactor: { enabled: boolean; recoveryCodesLeft: number }
}

export class GetMe {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { userId: string }): Promise<Me> {
    const user = await this.deps.users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')

    const companies: MeCompany[] = []
    for (const membership of await this.deps.memberships.listForUser(user.id)) {
      const company = await this.deps.companies.findById(membership.companyId)
      if (!company) continue
      companies.push({
        companyId: company.id,
        name: company.name,
        role: membership.role,
        projectIds: membership.projectIds,
      })
    }
    const twoFactor = await this.deps.twoFactors.findByUser(user.id)
    const enabled = (twoFactor?.enabledAt ?? null) !== null
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerifiedAt !== null,
      },
      companies,
      twoFactor: {
        enabled,
        recoveryCodesLeft: enabled
          ? await this.deps.recoveryCodes.countUnused(user.id)
          : 0,
      },
    }
  }
}
