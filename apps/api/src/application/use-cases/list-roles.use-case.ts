import type { AgentRoleRepository } from '@capricorn/database'

import { listHireableRoles, type RoleView } from './agent-roles.js'

export interface ListRolesDeps {
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
}

/** Funções que dá para contratar: o catálogo primeiro, depois as da empresa (mais antiga primeiro). */
export class ListRoles {
  constructor(private readonly deps: ListRolesDeps) {}

  execute(input: { companyId: string }): Promise<RoleView[]> {
    return listHireableRoles(this.deps.agentRoles, input.companyId)
  }
}
