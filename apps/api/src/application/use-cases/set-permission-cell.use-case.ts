import type { PermissionAction, PermissionLevel } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility, PersonContext } from '@capricorn/authz'
import type { ProjectRepository } from '@capricorn/database'

import {
  assertProjectVisible,
  GetProjectPermissions,
  type GetProjectPermissionsDeps,
  type PermissionMatrix,
  type ProjectPermissionsView,
} from './get-project-permissions.use-case.js'

export const MATRIX_FORBIDDEN_MESSAGE = 'Só Dono ou Admin mudam permissões.'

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
 * Audita `permission.matrix_changed` só quando o nível mudou.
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
    if (previous !== level) {
      await this.deps.audit.record({
        companyId,
        actorType: 'person',
        actorId: person.userId,
        action: 'permission.matrix_changed',
        subjectType: 'Project',
        subjectId: projectId,
        outcome: 'success',
        metadata: { rank, action, from: previous, to: level },
      })
    }
    return this.view.execute({ person, companyId, projectId })
  }
}
