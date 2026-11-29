import {
  MANAGE_TEAMS_FORBIDDEN_MESSAGE,
  SQUAD_OTHER_TEAM_MESSAGE,
} from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import {
  type AgentRepository,
  type SpendingRepository,
  SquadNameTakenError,
  type TeamRepository,
} from '@capricorn/database'

import { ConflictError, UnprocessableError } from '../errors.js'
import { CAPRI_ROLE_ID, findCompanyAgent } from './agent-detail.js'
import { tidyName } from './agent-roles.js'
import { assertSquadLimitFits } from './set-spending-limit.use-case.js'

export interface CreateSquadDeps {
  readonly teams: Pick<TeamRepository, 'listTree' | 'createSquad'>
  readonly agents: Pick<AgentRepository, 'findDetail'>
  readonly spending: Pick<SpendingRepository, 'listLimits'>
  readonly audit: AuditLog
}

export interface CreateSquadInput {
  readonly ability: PersonAbility
  readonly companyId: string
  readonly userId: string
  readonly teamId: string
  readonly name: string
  readonly memberIds: readonly string[]
  /** `null`: sem limite próprio. */
  readonly monthlyLimitUsd: number | null
}

export const TEAM_NOT_FOUND_MESSAGE = 'Equipe não encontrada.'

export const squadNameTakenMessage = (name: string) =>
  `Já existe um squad chamado ${name}.`

/**
 * Cria um squad na equipe (Dono ou Admin), já com os membros e, se quiser, o limite do mês.
 * Os membros têm de ser de um squad da mesma equipe (a Capri e quem não tem squad não entram).
 * Nome em uso → 409 `squad_name_taken`; limite acima do da empresa → 422. Audita `squad.created`.
 */
export class CreateSquad {
  constructor(private readonly deps: CreateSquadDeps) {}

  async execute(input: CreateSquadInput): Promise<{ id: string }> {
    if (input.ability.cannot('create', 'Squad')) {
      throw new AuthError('forbidden', MANAGE_TEAMS_FORBIDDEN_MESSAGE)
    }
    const { companyId, teamId, monthlyLimitUsd } = input
    const name = tidyName(input.name)
    const memberIds = [...new Set(input.memberIds)]
    const tree = await this.deps.teams.listTree(companyId)
    const team = tree.find((t) => t.id === teamId)
    if (!team) throw new AuthError('not_found', TEAM_NOT_FOUND_MESSAGE)
    for (const memberId of memberIds) {
      const member = await findCompanyAgent(
        this.deps.agents,
        companyId,
        memberId,
      )
      if (
        member.roleId === CAPRI_ROLE_ID ||
        member.teamSector !== team.sector
      ) {
        throw new UnprocessableError(
          'squad_other_team',
          SQUAD_OTHER_TEAM_MESSAGE,
        )
      }
    }
    if (monthlyLimitUsd !== null) {
      await assertSquadLimitFits(this.deps, companyId, monthlyLimitUsd)
    }

    let created: { id: string }
    try {
      created = await this.deps.teams.createSquad({
        companyId,
        teamId,
        name,
        memberIds,
        createdByUserId: input.userId,
        monthlyLimitUsd,
      })
    } catch (error) {
      if (error instanceof SquadNameTakenError) {
        throw new ConflictError('squad_name_taken', squadNameTakenMessage(name))
      }
      throw error
    }
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'squad.created',
      subjectType: 'Squad',
      subjectId: created.id,
      outcome: 'success',
      metadata: { teamId, name, memberIds, monthlyLimitUsd },
    })
    return created
  }
}
