import { subject } from '@casl/ability'

import { defineAbilityForPerson, type Role, ROLES } from '@capricorn/authz'

import type { CompanyMembership } from '../api/types'

export type InviteRole = Exclude<Role, 'owner'>

/** Papéis que um convite pode dar (a API não convida ninguém como Dono). */
const INVITE_ROLES: readonly InviteRole[] = ['admin', 'member']

export type CompanyPermissions = {
  /** "Convidar pessoa". */
  invite: boolean
  /** Papéis oferecidos no convite. */
  inviteRoles: InviteRole[]
  /** Lista de convites pendentes (a API só mostra a quem convida). */
  seeInvites: boolean
  revokeInvite: boolean
  /** Muda papéis ou remove alguém (Dono/Admin). */
  manageMembers: boolean
  /**
   * Papéis que dá para escolher para esta pessoa, contando o atual; vazio
   * quando o papel dela não pode mudar. Como a API: confere o papel atual e
   * o novo (Admin não mexe em Dono nem promove a Dono).
   */
  rolesFor: (member: { role: Role }) => Role[]
  remove: (member: { role: Role }) => boolean
  /** "Contratar agente" (Dono/Admin). */
  hireAgent: boolean
  /** Muda os limites do mês da empresa e dos squads (Dono/Admin). */
  editLimits: boolean
  /** Cria equipes e squads, troca líder e move agentes (Dono/Admin). */
  manageTeams: boolean
  /** "Abrir pasta" (Dono/Admin): liga uma pasta do computador como projeto. */
  openFolder: boolean
  /** "Revogar" uma exceção "Sempre para" do projeto (Dono/Admin). */
  revokeException: boolean
  /** Clicar nas células editáveis da matriz do projeto (Dono/Admin). */
  editPermissions: boolean
  /** "Dar exceção" no projeto (Dono/Admin). */
  grantException: boolean
}

/**
 * Permissões de quem está logado nesta empresa, com as mesmas regras CASL da
 * API (`defineAbilityForPerson`). Só esconde ações: quem decide é a API, e a
 * UI ainda trata 403/409.
 */
export function companyPermissions(
  userId: string,
  company: CompanyMembership,
): CompanyPermissions {
  const ability = defineAbilityForPerson({
    kind: 'person',
    userId,
    companyId: company.companyId,
    role: company.role,
    projectIds: company.projectIds,
  })
  const membership = (role: Role) => subject('Membership', { role })

  const inviteRoles = INVITE_ROLES.filter((role) =>
    ability.can('create', subject('Invite', { role })),
  )
  const rolesFor = ({ role }: { role: Role }) =>
    ability.can('update', membership(role))
      ? ROLES.filter((next) => ability.can('update', membership(next)))
      : []

  return {
    invite: inviteRoles.length > 0,
    inviteRoles,
    seeInvites: ability.can('create', 'Invite'),
    revokeInvite: ability.can('revoke', 'Invite'),
    manageMembers:
      ability.can('update', 'Membership') ||
      ability.can('delete', 'Membership'),
    rolesFor,
    remove: ({ role }) => ability.can('delete', membership(role)),
    hireAgent: ability.can('hire', 'Agent'),
    editLimits: ability.can('update', 'Budget'),
    manageTeams: ability.can('update', 'Squad'),
    openFolder: ability.can('create', 'Project'),
    revokeException: ability.can('revoke', 'PermissionException'),
    editPermissions: ability.can('update', 'ProjectRankRestriction'),
    grantException: ability.can('create', 'PermissionException'),
  }
}
