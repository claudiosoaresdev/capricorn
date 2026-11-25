import type { VerificationToken } from '../../domain/entities.ts'

export interface VerificationTokenRepository {
  create(token: VerificationToken): Promise<void>
  findByHash(tokenHash: string): Promise<VerificationToken | null>
  /** Atômico: devolve `false` se o token já estava usado. */
  markUsed(id: string, at: Date): Promise<boolean>
  invalidateActive(
    userId: string,
    purpose: VerificationToken['purpose'],
    at: Date,
  ): Promise<void>
}
