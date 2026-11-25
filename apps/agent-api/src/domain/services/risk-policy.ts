import {
  isReadOnly,
  type PermissionSet,
} from '../value-objects/permission-set.js'

/** Ações que podem alterar algo fora do agente exigem aprovação humana. */
export function requiresApproval(permissions: PermissionSet): boolean {
  return !isReadOnly(permissions)
}
