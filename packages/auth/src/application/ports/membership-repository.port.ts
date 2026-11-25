import type { Role } from '@capricorn/authz'

import type { Membership } from '../../domain/entities.ts'

export interface MembershipRepository {
  findById(id: string): Promise<Membership | null>
  findByUserAndCompany(
    userId: string,
    companyId: string,
  ): Promise<Membership | null>
  findByEmailAndCompany(
    email: string,
    companyId: string,
  ): Promise<Membership | null>
  listForUser(userId: string): Promise<Membership[]>
  listByCompany(companyId: string): Promise<Membership[]>
  create(membership: Membership): Promise<void>
  /** Sem checagem de Dono: use `updateRoleUnlessLastOwner` nos fluxos de pessoas. */
  updateRole(id: string, role: Role): Promise<void>
  /** Sem checagem de Dono: use `removeUnlessLastOwner` nos fluxos de pessoas. */
  remove(id: string): Promise<void>
  /**
   * Atômico: troca o papel, a menos que o vínculo seja o único Dono da empresa e o
   * novo papel não seja Dono — nesse caso não muda nada e devolve `false`.
   * Id inexistente não muda nada e devolve `true`.
   */
  updateRoleUnlessLastOwner(id: string, role: Role): Promise<boolean>
  /**
   * Atômico: remove o vínculo, a menos que ele seja o único Dono da empresa — nesse
   * caso não muda nada e devolve `false`. Id inexistente devolve `true`.
   */
  removeUnlessLastOwner(id: string): Promise<boolean>
  countOwners(companyId: string): Promise<number>
}
