import type { Company, Membership } from '../../domain/entities.ts'

export interface CompanyRepository {
  findById(id: string): Promise<Company | null>
  createWithOwnerAndCapri(input: {
    company: Company
    ownerMembership: Membership
    capriAgentId: string
  }): Promise<void>
}
