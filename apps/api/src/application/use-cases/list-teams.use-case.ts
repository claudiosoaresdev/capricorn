import {
  type AgentRole,
  findCatalogRole,
  type Sector,
  SECTOR_LABELS,
  squadLeader,
} from '@capricorn/agents'
import type {
  AgentRankName,
  AgentRoleRepository,
  TeamRepository,
} from '@capricorn/database'
import { agentIconFor } from '@capricorn/design-tokens'

import { companyRoleView } from './agent-roles.js'

export interface ListTeamsDeps {
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
}

export interface AgentCard {
  id: string
  name: string
  rank: AgentRankName
  iconFace: number
  iconScheme: 'a' | 'b'
  /** `null` se a função do agente não existe mais. */
  roleTitle: string | null
}

export interface TeamView {
  id: string
  sector: Sector
  label: string
  squads: {
    id: string
    name: string
    leader: { id: string; name: string; rank: AgentRankName } | null
    agents: AgentCard[]
  }[]
}

/**
 * Equipes → squads → agentes da empresa. O líder de cada squad é o de maior rank entre os que
 * podem liderar (`squadLeader`); o rosto é o gravado ou, sem ele, o sorteio estável pelo id.
 */
export class ListTeams {
  constructor(private readonly deps: ListTeamsDeps) {}

  async execute(input: { companyId: string }): Promise<TeamView[]> {
    const [tree, own] = await Promise.all([
      this.deps.teams.listTree(input.companyId),
      this.deps.agentRoles.listByCompany(input.companyId),
    ])
    const ownById = new Map(own.map((r) => [r.id, companyRoleView(r)]))
    const roleOf = (roleId: string | null): AgentRole | undefined =>
      roleId === null
        ? undefined
        : (findCatalogRole(roleId) ?? ownById.get(roleId))

    return tree.map((team) => ({
      id: team.id,
      sector: team.sector,
      label: SECTOR_LABELS[team.sector],
      squads: team.squads.map((squad) => {
        const members = squad.agents.map((agent) => {
          const role = roleOf(agent.roleId)
          return { ...agent, role, canLeadSquad: role?.canLeadSquad ?? false }
        })
        const leader = squadLeader(members)
        return {
          id: squad.id,
          name: squad.name,
          leader: leader
            ? { id: leader.id, name: leader.name, rank: leader.rank }
            : null,
          agents: members.map((agent) => {
            const icon =
              agent.iconFace !== null && agent.iconScheme !== null
                ? { face: agent.iconFace, scheme: agent.iconScheme }
                : agentIconFor(agent.id)
            return {
              id: agent.id,
              name: agent.name,
              rank: agent.rank,
              iconFace: icon.face,
              iconScheme: icon.scheme,
              roleTitle: agent.role?.title ?? null,
            }
          }),
        }
      }),
    }))
  }
}
