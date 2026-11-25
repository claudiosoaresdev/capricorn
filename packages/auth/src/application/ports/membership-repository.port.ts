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
  updateRole(id: string, role: Role): Promise<void>
  remove(id: string): Promise<void>
  countOwners(companyId: string): Promise<number>
}
