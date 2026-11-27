import {
  defaultModelFor,
  drawAgentIcon,
  drawAgentName,
  drawPersonality,
  type Personality,
  reportSample,
} from '@capricorn/agents'
import type { PersonAbility } from '@capricorn/authz'
import type { AgentRepository, AgentRoleRepository } from '@capricorn/database'

import type { RandomPort } from '../ports/outbound/random.port.js'
import { assertCanHire, findHireableRole } from './agent-roles.js'

export interface DrawHireDeps {
  readonly agents: Pick<AgentRepository, 'listNameKeys'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly random: RandomPort
}

export interface HireDraw {
  name: string
  iconFace: number
  iconScheme: 'a' | 'b'
  personality: Personality
  reportSample: string
  modelId: string
}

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
    const { random } = this.deps
    const name = drawAgentName(taken, random)
    const icon = drawAgentIcon(random)
    const personality = drawPersonality(random)
    return {
      name,
      iconFace: icon.face,
      iconScheme: icon.scheme,
      personality,
      reportSample: reportSample(personality, role),
      modelId: defaultModelFor('recruit'),
    }
  }
}
