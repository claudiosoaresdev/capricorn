import type { AgentRoleRepository, TeamRepository } from '@capricorn/database'

import {
  type AgentCard,
  loadRoleLookup,
  type TeamView,
  toAgentCard,
  toTeamViews,
} from './team-view.js'

export interface ListTeamsDeps {
  readonly teams: Pick<TeamRepository, 'listTree' | 'findCapri'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
}

/**
 * A Capri (fora de qualquer squad) e as equipes → squads → agentes da empresa. O líder de cada
 * squad é o escolhido por Dono/Admin, enquanto ainda vale, ou o de maior rank entre os que
 * podem liderar; o rosto é o gravado ou, sem ele, o sorteio estável pelo id.
 */
export class ListTeams {
  constructor(private readonly deps: ListTeamsDeps) {}

  async execute(input: {
    companyId: string
  }): Promise<{ capri: AgentCard | null; teams: TeamView[] }> {
    const [tree, capri, roleOf] = await Promise.all([
      this.deps.teams.listTree(input.companyId),
      this.deps.teams.findCapri(input.companyId),
      loadRoleLookup(this.deps.agentRoles, input.companyId),
    ])
    return {
      capri: capri && toAgentCard(capri, roleOf),
      teams: toTeamViews(tree, roleOf),
    }
  }
}
