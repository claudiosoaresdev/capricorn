import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility, PersonContext } from '@capricorn/authz'
import type { PermissionExceptionRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import {
  assertProjectVisible,
  type GetProjectPermissionsDeps,
} from './get-project-permissions.use-case.js'

export const REVOKE_FORBIDDEN_MESSAGE = 'Só Dono ou Admin revogam exceções.'
export const EXCEPTION_NOT_FOUND_MESSAGE = 'Exceção não encontrada.'
export const EXCEPTION_ALREADY_REVOKED_MESSAGE = 'Esta exceção já foi revogada.'

export interface RevokePermissionExceptionDeps extends GetProjectPermissionsDeps {
  readonly permissionExceptions: GetProjectPermissionsDeps['permissionExceptions'] & {
    revoke: PermissionExceptionRepository['revoke']
  }
  readonly audit: AuditLog
}

export interface RevokePermissionExceptionInput {
  readonly ability: PersonAbility
  readonly person: PersonContext
  readonly companyId: string
  readonly projectId: string
  readonly exceptionId: string
}

/**
 * Revoga uma exceção "Sempre para" (só Dono e Admin). Inexistente ou de outro projeto → 404;
 * já revogada → 409 `exception_already_revoked`. Audita `permission.exception_revoked`.
 */
export class RevokePermissionException {
  constructor(private readonly deps: RevokePermissionExceptionDeps) {}

  async execute(input: RevokePermissionExceptionInput): Promise<void> {
    const { ability, person, companyId, projectId, exceptionId } = input
    if (ability.cannot('revoke', 'PermissionException')) {
      throw new AuthError('forbidden', REVOKE_FORBIDDEN_MESSAGE)
    }
    await assertProjectVisible(this.deps, { person, companyId, projectId })
    const exceptions = this.deps.permissionExceptions
    const [active, revoked] = await Promise.all([
      exceptions.listActiveForProject(projectId),
      exceptions.listRevokedForProject(projectId, new Date(0)),
    ])
    const found = active.find((e) => e.id === exceptionId)
    if (!found) {
      if (revoked.some((e) => e.id === exceptionId)) {
        throw new ConflictError(
          'exception_already_revoked',
          EXCEPTION_ALREADY_REVOKED_MESSAGE,
        )
      }
      throw new AuthError('not_found', EXCEPTION_NOT_FOUND_MESSAGE)
    }
    const done = await exceptions.revoke(
      exceptionId,
      projectId,
      person.userId,
      'manual',
      this.deps.clock.now(),
    )
    // outra pessoa revogou entre a leitura e a gravação
    if (!done) {
      throw new ConflictError(
        'exception_already_revoked',
        EXCEPTION_ALREADY_REVOKED_MESSAGE,
      )
    }
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: person.userId,
      action: 'permission.exception_revoked',
      subjectType: 'PermissionException',
      subjectId: exceptionId,
      outcome: 'success',
      metadata: {
        projectId,
        agentId: found.agentId,
        action: found.action,
      },
    })
  }
}
