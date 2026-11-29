import {
  MANAGE_TEAMS_FORBIDDEN_MESSAGE,
  NOT_SQUAD_MEMBER_MESSAGE,
  roleCannotLeadMessage,
} from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { TeamRepository } from '@capricorn/database'

import { UnprocessableError } from '../errors.js'
import { SQUAD_NOT_FOUND_MESSAGE } from './set-spending-limit.use-case.js'
import {
  loadRoleLookup,
  type TeamView,
  type TeamViewDeps,
  toTeamViews,
} from './team-view.js'

export interface SetSquadLeaderDeps extends TeamViewDeps {
  readonly teams: TeamViewDeps['teams'] & Pick<TeamRepository, 'setLeader'>
  readonly audit: AuditLog
}

export interface SetSquadLeaderInput {
  readonly ability: PersonAbility
  readonly companyId: string
  readonly userId: string
  readonly squadId: string
  readonly choice: { mode: 'auto' } | { mode: 'manual'; agentId: string }
}

/**
 * Escolhe o líder do squad à mão ou volta ao automático (Dono ou Admin). O escolhido tem de ser
 * do squad (422 `not_squad_member`) e de uma função que lidera (422 `role_cannot_lead`). Devolve
 * a equipe do squad e audita `squad.leader_changed` com o líder de antes e o de agora.
 */
export class SetSquadLeader {
  constructor(private readonly deps: SetSquadLeaderDeps) {}

  async execute(input: SetSquadLeaderInput): Promise<TeamView> {
    if (input.ability.cannot('update', 'Squad')) {
      throw new AuthError('forbidden', MANAGE_TEAMS_FORBIDDEN_MESSAGE)
    }
    const { companyId, squadId, choice } = input
    const [tree, roleOf] = await Promise.all([
      this.deps.teams.listTree(companyId),
      loadRoleLookup(this.deps.agentRoles, companyId),
    ])
    const team = tree.find((t) => t.squads.some((s) => s.id === squadId))
    const squad = team?.squads.find((s) => s.id === squadId)
    if (!squad) throw new AuthError('not_found', SQUAD_NOT_FOUND_MESSAGE)
    if (choice.mode === 'manual') {
      const agent = squad.agents.find((a) => a.id === choice.agentId)
      if (!agent) {
        throw new UnprocessableError(
          'not_squad_member',
          NOT_SQUAD_MEMBER_MESSAGE,
        )
      }
      if (!roleOf(agent.roleId)?.canLeadSquad) {
        throw new UnprocessableError(
          'role_cannot_lead',
          roleCannotLeadMessage(agent.name),
        )
      }
    }

    const leaderOf = (views: TeamView[]) =>
      views.flatMap((t) => t.squads).find((s) => s.id === squadId)?.leader
        ?.id ?? null
    const from = leaderOf(toTeamViews(tree, roleOf))
    await this.deps.teams.setLeader({
      squadId,
      mode: choice.mode,
      leaderId: choice.mode === 'manual' ? choice.agentId : null,
      setByUserId: input.userId,
    })
    const views = toTeamViews(await this.deps.teams.listTree(companyId), roleOf)
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'squad.leader_changed',
      subjectType: 'Squad',
      subjectId: squadId,
      outcome: 'success',
      metadata: { from, to: leaderOf(views), mode: choice.mode },
    })
    return views.find((t) => t.id === team!.id)!
  }
}
