import {
  defineAbilityForPerson,
  type PersonAbility,
  type Role,
} from '@capricorn/authz'

/** Regras de uma pessoa da Acme (`user-ana` por padrão). */
export function abilityOf(
  role: Role,
  projectIds: readonly string[] = [],
  userId = 'user-ana',
): PersonAbility {
  return defineAbilityForPerson({
    kind: 'person',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
}
