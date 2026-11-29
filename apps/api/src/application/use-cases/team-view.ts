import {
  type AgentRole,
  effectiveSquadLeader,
  findCatalogRole,
  type LeaderMode,
  type Sector,
  SECTOR_LABELS,
} from '@capricorn/agents'
import type {
  AgentRankName,
  AgentRoleRepository,
  TeamRepository,
  TeamTree,
  TeamTreeAgent,
} from '@capricorn/database'
import { agentIconFor } from '@capricorn/design-tokens'

import { companyRoleView } from './agent-roles.js'

export interface AgentCard {
  id: string
  name: string
  rank: AgentRankName
  iconFace: number
  iconScheme: 'a' | 'b'
  /** `null` se a função do agente não existe mais. */
  roleTitle: string | null
  /** A função lidera squad (`false` sem função). */
  canLeadSquad: boolean
  /** Desempate do líder automático: contratado primeiro. */
  hiredAt: Date
  /** Rodando algo agora, parado, ou novo (nunca rodou nada). */
  status: 'working' | 'idle' | 'new'
}

export interface SquadView {
  id: string
  name: string
  /** O líder de fato (o escolhido, se ainda vale, ou o automático). */
  leader: { id: string; name: string; rank: AgentRankName } | null
  leaderMode: LeaderMode
  /** Quem escolheu o líder à mão; `null` no automático. */
  leaderSetByName: string | null
  /** `null`: a Capri. */
  createdByName: string | null
  createdAt: Date
  agents: AgentCard[]
}

export interface TeamView {
  id: string
  sector: Sector
  label: string
  squads: SquadView[]
}

export interface TeamViewDeps {
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
}

/** A função do catálogo ou da empresa; `undefined` se sumiu. */
export type RoleLookup = (roleId: string | null) => AgentRole | undefined

export async function loadRoleLookup(
  agentRoles: TeamViewDeps['agentRoles'],
  companyId: string,
): Promise<RoleLookup> {
  const own = await agentRoles.listByCompany(companyId)
  const ownById = new Map(own.map((r) => [r.id, companyRoleView(r)]))
  return (roleId) =>
    roleId === null
      ? undefined
      : (findCatalogRole(roleId) ?? ownById.get(roleId))
}

const statusOf = (agent: TeamTreeAgent): AgentCard['status'] =>
  agent.activeRuns > 0 ? 'working' : agent.hasRuns ? 'idle' : 'new'

/** O rosto gravado ou, sem ele, o sorteio estável pelo id. */
export function toAgentCard(
  agent: TeamTreeAgent,
  roleOf: RoleLookup,
): AgentCard {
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
    roleTitle: roleOf(agent.roleId)?.title ?? null,
    canLeadSquad: roleOf(agent.roleId)?.canLeadSquad ?? false,
    hiredAt: agent.hiredAt,
    status: statusOf(agent),
  }
}

/** Equipes → squads → agentes, com o líder efetivo de cada squad. */
export function toTeamViews(
  tree: readonly TeamTree[],
  roleOf: RoleLookup,
): TeamView[] {
  return tree.map((team) => ({
    id: team.id,
    sector: team.sector,
    label: SECTOR_LABELS[team.sector],
    squads: team.squads.map((squad) => {
      const members = squad.agents.map((agent) => ({
        ...agent,
        canLeadSquad: roleOf(agent.roleId)?.canLeadSquad ?? false,
      }))
      const leader = effectiveSquadLeader(members, {
        mode: squad.leaderMode,
        leaderId: squad.leaderId,
      })
      return {
        id: squad.id,
        name: squad.name,
        leader: leader
          ? { id: leader.id, name: leader.name, rank: leader.rank }
          : null,
        leaderMode: squad.leaderMode,
        leaderSetByName: squad.leaderSetBy?.name ?? null,
        createdByName: squad.createdBy?.name ?? null,
        createdAt: squad.createdAt,
        agents: squad.agents.map((agent) => toAgentCard(agent, roleOf)),
      }
    }),
  }))
}

export async function loadTeamViews(
  deps: TeamViewDeps,
  companyId: string,
): Promise<TeamView[]> {
  const [tree, roleOf] = await Promise.all([
    deps.teams.listTree(companyId),
    loadRoleLookup(deps.agentRoles, companyId),
  ])
  return toTeamViews(tree, roleOf)
}
