import type { AgentRoleRepository } from '@capricorn/database'

import {
  catalogRoleViews,
  companyRoleView,
  type RoleView,
} from './agent-roles.js'

export interface ListRolesDeps {
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
}

/** Funções que dá para contratar: o catálogo primeiro, depois as da empresa (mais antiga primeiro). */
export class ListRoles {
  constructor(private readonly deps: ListRolesDeps) {}

  async execute(input: { companyId: string }): Promise<RoleView[]> {
    const own = await this.deps.agentRoles.listByCompany(input.companyId)
    return [...catalogRoleViews(), ...own.map(companyRoleView)]
  }
}
