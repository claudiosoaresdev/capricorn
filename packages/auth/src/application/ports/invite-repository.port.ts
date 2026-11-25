import type { Invite } from '../../domain/entities.ts'

export interface InviteRepository {
  create(invite: Invite): Promise<void>
  findById(id: string): Promise<Invite | null>
  findByHash(tokenHash: string): Promise<Invite | null>
  /** Convites não aceitos, não revogados e não expirados. */
  listPending(companyId: string, now: Date): Promise<Invite[]>
  revoke(id: string, at: Date): Promise<void>
  markAccepted(id: string, at: Date): Promise<void>
  /** Revoga os convites pendentes da empresa para o e-mail. */
  invalidatePending(companyId: string, email: string, at: Date): Promise<void>
}
