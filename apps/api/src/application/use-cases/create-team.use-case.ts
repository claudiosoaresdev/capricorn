import {
  MANAGE_TEAMS_FORBIDDEN_MESSAGE,
  type Sector,
  teamExistsMessage,
} from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import { TeamExistsError, type TeamRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import { loadTeamViews, type TeamView, type TeamViewDeps } from './team-view.js'

export interface CreateTeamDeps extends TeamViewDeps {
  readonly teams: TeamViewDeps['teams'] & Pick<TeamRepository, 'createTeam'>
  readonly audit: AuditLog
}

export interface CreateTeamInput {
  readonly ability: PersonAbility
  readonly companyId: string
  readonly userId: string
  readonly sector: Sector
}

/**
 * Cria a equipe de um setor (Dono ou Admin). Uma por setor: a segunda → 409 `team_exists`.
 * Audita `team.created`.
 */
export class CreateTeam {
  constructor(private readonly deps: CreateTeamDeps) {}

  async execute(input: CreateTeamInput): Promise<TeamView> {
    if (input.ability.cannot('create', 'Team')) {
      throw new AuthError('forbidden', MANAGE_TEAMS_FORBIDDEN_MESSAGE)
    }
    const { companyId, sector } = input
    let created: { id: string }
    try {
      created = await this.deps.teams.createTeam({ companyId, sector })
    } catch (error) {
      if (error instanceof TeamExistsError) {
        throw new ConflictError('team_exists', teamExistsMessage(sector))
      }
      throw error
    }
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'team.created',
      subjectType: 'Team',
      subjectId: created.id,
      outcome: 'success',
      metadata: { sector },
    })
    const views = await loadTeamViews(this.deps, companyId)
    return views.find((team) => team.id === created.id)!
  }
}
