import type { PersonAbility } from '@capricorn/authz'
import type { AgentRepository, AgentRoleRepository } from '@capricorn/database'

import type { RandomPort } from '../ports/outbound/random.port.js'
import {
  drawHireCandidate,
  type HireCandidate,
} from '../services/hire-candidate.js'
import { assertCanHire, findHireableRole } from './agent-roles.js'

export interface DrawHireDeps {
  readonly agents: Pick<AgentRepository, 'listNameKeys'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly random: RandomPort
}

export type HireDraw = HireCandidate

/**
 * Sorteia nome livre, rosto e personalidade para contratar na função. Não grava nada: dá para
 * sortear de novo quantas vezes quiser; o nome só é reservado na contratação.
 */
export class DrawHire {
  constructor(private readonly deps: DrawHireDeps) {}

  async execute(input: {
    ability: PersonAbility
    companyId: string
    roleId: string
  }): Promise<HireDraw> {
    assertCanHire(input.ability)
    const role = await findHireableRole(
      this.deps.agentRoles,
      input.companyId,
      input.roleId,
    )
    const taken = new Set(await this.deps.agents.listNameKeys(input.companyId))
    return drawHireCandidate(taken, this.deps.random, role)
  }
}
