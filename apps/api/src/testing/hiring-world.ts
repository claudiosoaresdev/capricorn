import type { Sector } from '@capricorn/agents'
import { defineAbilityForPerson, type Role } from '@capricorn/authz'

import type {
  InMemoryAgent,
  InMemoryAgentRepositories,
} from './in-memory-agent-repositories.js'

/** Regras de uma pessoa com o papel dado na empresa (padrão: Acme). */
export const abilityOf = (role: Role, companyId = 'acme') =>
  defineAbilityForPerson({
    kind: 'person',
    userId: 'u1',
    companyId,
    role,
    projectIds: [],
  })

/** Equipe do setor (criada se faltar) e um squad dentro dela. */
export function seedSquad(
  repos: InMemoryAgentRepositories,
  squad: {
    id: string
    name: string
    sector: Sector
    companyId?: string
    createdAt?: Date
  },
): void {
  const companyId = squad.companyId ?? 'acme'
  const createdAt = squad.createdAt ?? new Date('2026-11-01T00:00:00Z')
  let team = [...repos.data.teams.values()].find(
    (t) => t.companyId === companyId && t.sector === squad.sector,
  )
  if (!team) {
    team = {
      id: `team-${squad.sector}-${companyId}`,
      companyId,
      sector: squad.sector,
      createdAt,
    }
    repos.data.teams.set(team.id, team)
  }
  repos.data.squads.set(squad.id, {
    id: squad.id,
    companyId,
    teamId: team.id,
    name: squad.name,
    createdAt,
  })
}

/** Agente já contratado (padrão: Acme, recruta). */
export function seedAgent(
  repos: InMemoryAgentRepositories,
  agent: Partial<InMemoryAgent> & { id: string; name: string },
): void {
  repos.data.agents.set(agent.id, {
    companyId: 'acme',
    rank: 'recruit',
    ...agent,
  })
}
