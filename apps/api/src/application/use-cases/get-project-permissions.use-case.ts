import { AuthError } from '@capricorn/auth'
import {
  AGENT_ACTIONS,
  type AgentContext,
  type AgentDecision,
  decideAgentAction,
  type PersonContext,
  type ProjectPolicy,
  RANK_ORDER,
  RANKS,
} from '@capricorn/authz'
import type {
  PermissionExceptionRepository,
  PermissionExceptionView,
  ProjectRepository,
} from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import { PROJECT_NOT_FOUND_MESSAGE } from './list-approvals.use-case.js'

/** Quanto tempo uma exceção revogada continua aparecendo em "Caíram". */
export const FALLEN_WINDOW_MS = 7 * 86_400_000

type Upper<T extends string> = Uppercase<T>
type RankName = Upper<(typeof RANKS)[number]>
type ActionName = Upper<(typeof AGENT_ACTIONS)[number]>

/** Ranks e ações em maiúsculas, como no resto da API (`OPERATOR`, `RUN_COMMAND`). */
export type PermissionMatrix = Record<
  RankName,
  Record<ActionName, AgentDecision>
>

/** Uma exceção "Sempre para" como a tela vê (datas em ISO; rank e ação em maiúsculas). */
export interface ExceptionItem {
  id: string
  agentId: string
  agentName: string
  /** O rank de hoje do agente. */
  agentRank: RankName
  /** O rank do agente quando a exceção foi dada: ela vale enquanto ele for esse ou mais. */
  grantedAtRank: RankName
  action: ActionName
  grantedByName: string
  createdAt: string
  revokedAt: string | null
  reason: 'manual' | 'rank_dropped' | null
}

export interface ProjectPermissionsView {
  matrix: PermissionMatrix
  /** As exceções que valem hoje. */
  exceptions: ExceptionItem[]
  /** Revogadas nos últimos 7 dias ou que o rank do agente deixou para trás. */
  fallen: ExceptionItem[]
}

export interface GetProjectPermissionsDeps {
  readonly projects: Pick<
    ProjectRepository,
    'findManyByIds' | 'findRankPolicies'
  >
  readonly permissionExceptions: Pick<
    PermissionExceptionRepository,
    'listActiveForProject' | 'listRevokedForProject'
  >
  readonly clock: ClockPort
}

export interface GetProjectPermissionsInput {
  readonly person: PersonContext
  readonly companyId: string
  readonly projectId: string
}

const lower = <T extends string>(value: T) =>
  value.toLowerCase() as Lowercase<T>
const upper = <T extends string>(value: T) =>
  value.toUpperCase() as Uppercase<T>

/**
 * Dono e Admin veem qualquer projeto da empresa; Membro, só os dele. Fora do alcance (ou de
 * outra empresa, ou inexistente) → 404.
 */
export async function assertProjectVisible(
  deps: Pick<GetProjectPermissionsDeps, 'projects'>,
  { person, companyId, projectId }: GetProjectPermissionsInput,
): Promise<void> {
  const [project] = await deps.projects.findManyByIds([projectId])
  const reachable =
    person.role !== 'member' || person.projectIds.includes(projectId)
  if (!project || project.companyId !== companyId || !reachable) {
    throw new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE)
  }
}

const toItem = (
  view: PermissionExceptionView,
  revokedAt: Date | null,
  reason: ExceptionItem['reason'],
): ExceptionItem => ({
  id: view.id,
  agentId: view.agentId,
  agentName: view.agentName,
  agentRank: view.agentRank,
  grantedAtRank: view.grantedAtRank,
  action: view.action,
  grantedByName: view.grantedByName,
  createdAt: view.createdAt.toISOString(),
  revokedAt: revokedAt?.toISOString() ?? null,
  reason,
})

/**
 * A matriz do projeto (o padrão de cada rank com a política do projeto, sem exceções; o ✓ libera
 * mesmo acima do rank), as
 * exceções "Sempre para" ativas e as que caíram (revogadas nos últimos 7 dias, ou ativas mas
 * concedidas num rank acima do de hoje do agente: o `authz` já as ignora).
 */
export class GetProjectPermissions {
  constructor(private readonly deps: GetProjectPermissionsDeps) {}

  async execute(
    input: GetProjectPermissionsInput,
  ): Promise<ProjectPermissionsView> {
    await assertProjectVisible(this.deps, input)
    const since = new Date(this.deps.clock.now().getTime() - FALLEN_WINDOW_MS)
    const [matrix, active, revoked] = await Promise.all([
      this.matrix(input.projectId),
      this.deps.permissionExceptions.listActiveForProject(input.projectId),
      this.deps.permissionExceptions.listRevokedForProject(
        input.projectId,
        since,
      ),
    ])
    const exceptions: ExceptionItem[] = []
    const fallen: ExceptionItem[] = []
    for (const view of active) {
      const dropped =
        RANK_ORDER[lower(view.grantedAtRank)] >
        RANK_ORDER[lower(view.agentRank)]
      if (dropped) fallen.push(toItem(view, null, 'rank_dropped'))
      else exceptions.push(toItem(view, null, null))
    }
    for (const view of revoked) {
      fallen.push(
        toItem(
          view,
          view.revokedAt,
          view.revokedReason === 'rank_dropped' ? 'rank_dropped' : 'manual',
        ),
      )
    }
    return { matrix, exceptions, fallen }
  }

  private async matrix(projectId: string): Promise<PermissionMatrix> {
    const policies = await this.deps.projects.findRankPolicies(projectId)
    const entries = RANKS.map((rank) => {
      const row = policies.find((policy) => lower(policy.rank) === rank)
      const policy: ProjectPolicy = {
        allowed: row?.allowedActions.map(lower) ?? [],
        denied: row?.deniedActions.map(lower) ?? [],
        ask: row?.approvalActions.map(lower) ?? [],
      }
      const ctx: AgentContext = {
        kind: 'agent',
        agentId: '',
        companyId: '',
        rank,
        projectPolicies: { [projectId]: policy },
        exceptions: [],
      }
      return [
        upper(rank),
        Object.fromEntries(
          AGENT_ACTIONS.map((action) => [
            upper(action),
            decideAgentAction(ctx, action, projectId),
          ]),
        ),
      ]
    })
    return Object.fromEntries(entries) as PermissionMatrix
  }
}
