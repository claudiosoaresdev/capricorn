import type {
  AgentRoleRepository,
  PlanRepository,
  TeamRepository,
} from '@capricorn/database'

import {
  type AgentCard,
  loadRoleLookup,
  type SquadView,
  type TeamView,
  toAgentCard,
  toTeamViews,
} from './team-view.js'

export interface ListTeamsDeps {
  readonly teams: Pick<TeamRepository, 'listTree' | 'findCapri'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
  readonly plans: Pick<PlanRepository, 'countWaitingLeader'>
}

/** O squad da tela de equipes, com as tarefas de plano que esperam alguém poder liderar. */
export type ListedSquad = SquadView & { waitingTasks: number }
export type ListedTeam = Omit<TeamView, 'squads'> & { squads: ListedSquad[] }

/**
 * A Capri (fora de qualquer squad) e as equipes → squads → agentes da empresa. O líder de cada
 * squad é o escolhido por Dono/Admin, enquanto ainda vale, ou o de maior rank entre os que
 * podem liderar; o rosto é o gravado ou, sem ele, o sorteio estável pelo id. Cada squad traz
 * `waitingTasks`: as tarefas de plano "Sem líder" (`waiting_leader`) dele.
 */
export class ListTeams {
  constructor(private readonly deps: ListTeamsDeps) {}

  async execute(input: {
    companyId: string
  }): Promise<{ capri: AgentCard | null; teams: ListedTeam[] }> {
    const [tree, capri, roleOf, waiting] = await Promise.all([
      this.deps.teams.listTree(input.companyId),
      this.deps.teams.findCapri(input.companyId),
      loadRoleLookup(this.deps.agentRoles, input.companyId),
      this.deps.plans.countWaitingLeader(input.companyId),
    ])
    return {
      capri: capri && toAgentCard(capri, roleOf),
      teams: toTeamViews(tree, roleOf).map((team) => ({
        ...team,
        squads: team.squads.map((squad) => ({
          ...squad,
          waitingTasks: waiting.get(squad.id) ?? 0,
        })),
      })),
    }
  }
}
