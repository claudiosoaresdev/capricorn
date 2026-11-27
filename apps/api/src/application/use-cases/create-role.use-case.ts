import type { Sector } from '@capricorn/agents'
import type { PersonAbility } from '@capricorn/authz'
import type { AgentRoleRepository } from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import {
  assertCanHire,
  companyRoleView,
  type RoleView,
  tidyName,
} from './agent-roles.js'

export interface CreateRoleDeps {
  readonly agentRoles: Pick<AgentRoleRepository, 'create'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export interface NewRole {
  readonly title: string
  readonly sector: Sector
  readonly summary: string
  readonly responsibilities: readonly string[]
  readonly tools: readonly string[]
  readonly starterSkills: readonly string[]
  readonly canLeadSquad: boolean
}

/** Cria uma função própria da empresa (Dono ou Admin). */
export class CreateRole {
  constructor(private readonly deps: CreateRoleDeps) {}

  async execute(input: {
    ability: PersonAbility
    companyId: string
    userId: string
    role: NewRole
  }): Promise<RoleView> {
    assertCanHire(input.ability)
    const { role } = input
    const created = await this.deps.agentRoles.create({
      id: this.deps.ids.next(),
      companyId: input.companyId,
      sector: role.sector,
      title: tidyName(role.title),
      summary: role.summary,
      responsibilities: [...role.responsibilities],
      tools: [...role.tools],
      starterSkills: [...role.starterSkills],
      canLeadSquad: role.canLeadSquad,
      createdByUserId: input.userId,
      createdAt: this.deps.clock.now(),
    })
    return companyRoleView(created)
  }
}
