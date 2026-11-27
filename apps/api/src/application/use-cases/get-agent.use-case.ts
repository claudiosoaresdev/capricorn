import type { PersonAbility } from '@capricorn/authz'

import {
  type AgentDetail,
  type AgentDetailDeps,
  findCompanyAgent,
  toAgentDetail,
} from './agent-detail.js'

export type GetAgentDeps = AgentDetailDeps

/**
 * A ficha do agente, para qualquer vínculo da empresa (`canEdit` diz se a pessoa edita).
 * Agente de outra empresa ou inexistente → 404.
 */
export class GetAgent {
  constructor(private readonly deps: GetAgentDeps) {}

  async execute(input: {
    ability: PersonAbility
    companyId: string
    agentId: string
  }): Promise<AgentDetail> {
    const record = await findCompanyAgent(
      this.deps.agents,
      input.companyId,
      input.agentId,
    )
    return toAgentDetail(this.deps, record, input.ability)
  }
}
