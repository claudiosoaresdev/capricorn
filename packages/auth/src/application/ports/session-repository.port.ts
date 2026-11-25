import type { Session, SessionRevokedReason } from '../../domain/entities.ts'

export interface SessionRepository {
  create(session: Session): Promise<void>
  findById(id: string): Promise<Session | null>
  touch(id: string, at: Date): Promise<void>
  revoke(id: string, reason: SessionRevokedReason, at: Date): Promise<void>
  revokeAllForUser(
    userId: string,
    reason: SessionRevokedReason,
    at: Date,
    exceptSessionId?: string,
  ): Promise<void>
  /** Sessões não revogadas e não expiradas (`absoluteExpiresAt`). */
  listActiveForUser(userId: string, now: Date): Promise<Session[]>
  rename(id: string, deviceName: string): Promise<void>
}
