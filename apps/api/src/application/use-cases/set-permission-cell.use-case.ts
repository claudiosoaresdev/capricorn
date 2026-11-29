import type { PermissionAction, PermissionLevel } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import {
  type AgentContext,
  decideAgentAction,
  type PersonAbility,
  type PersonContext,
  type ProjectPolicy,
} from '@capricorn/authz'
import type { ProjectRepository } from '@capricorn/database'

import {
  assertProjectVisible,
  GetProjectPermissions,
  type GetProjectPermissionsDeps,
  type PermissionMatrix,
  type ProjectPermissionsView,
} from './get-project-permissions.use-case.js'

export const MATRIX_FORBIDDEN_MESSAGE = 'Só Dono ou Admin mudam permissões.'

/** O nível que a célula vale de fato: o gravado, ou o padrão do rank quando não há nada gravado. */
function effectiveLevel(
  rank: keyof PermissionMatrix,
  action: PermissionAction,
  stored: PermissionLevel | null,
): PermissionLevel {
  const name = action.toLowerCase() as Lowercase<PermissionAction>
  const policy: ProjectPolicy = {
    allowed: stored === 'allow' ? [name] : [],
    ask: stored === 'ask' ? [name] : [],
    denied: stored === 'deny' ? [name] : [],
  }
  const ctx: AgentContext = {
    kind: 'agent',
    agentId: '',
    companyId: '',
    rank: rank.toLowerCase() as Lowercase<typeof rank>,
    projectPolicies: { p: policy },
    exceptions: [],
  }
  return decideAgentAction(ctx, name, 'p')
}

export interface SetPermissionCellDeps extends GetProjectPermissionsDeps {
  readonly projects: GetProjectPermissionsDeps['projects'] &
    Pick<ProjectRepository, 'setRankCell'>
  readonly audit: AuditLog
}

export interface SetPermissionCellInput {
  readonly ability: PersonAbility
  readonly person: PersonContext
  readonly companyId: string
  readonly projectId: string
  readonly rank: keyof PermissionMatrix
  /** Só as editáveis; `MERGE`, `PLAN` e `HIRE` ficam no padrão do rank. */
  readonly action: PermissionAction
  readonly level: PermissionLevel
}

/**
 * Grava uma célula da matriz do projeto (rank × ação) e devolve as permissões recalculadas, no
 * mesmo formato do `GET …/permissions`. Só Dono e Admin (403); projeto fora do alcance → 404.
 * Audita `permission.matrix_changed` (de/para em níveis efetivos, com o padrão do rank quando a
 * célula estava vazia) só quando o nível efetivo mudou.
 */
export class SetPermissionCell {
  private readonly view: GetProjectPermissions

  constructor(private readonly deps: SetPermissionCellDeps) {
    this.view = new GetProjectPermissions(deps)
  }

  async execute(
    input: SetPermissionCellInput,
  ): Promise<ProjectPermissionsView> {
    const { ability, person, companyId, projectId, rank, action, level } = input
    if (ability.cannot('update', 'ProjectRankRestriction')) {
      throw new AuthError('forbidden', MATRIX_FORBIDDEN_MESSAGE)
    }
    await assertProjectVisible(this.deps, { person, companyId, projectId })
    const { previous } = await this.deps.projects.setRankCell({
      projectId,
      rank,
      action,
      level,
    })
    const from = effectiveLevel(rank, action, previous)
    if (from !== level) {
      await this.deps.audit.record({
        companyId,
        actorType: 'person',
        actorId: person.userId,
        action: 'permission.matrix_changed',
        subjectType: 'Project',
        subjectId: projectId,
        outcome: 'success',
        metadata: { rank, action, from, to: level },
      })
    }
    return this.view.execute({ person, companyId, projectId })
  }
}
