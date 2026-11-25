import type { MfaChallenge } from '../../domain/entities.ts'

export interface MfaChallengeRepository {
  create(challenge: MfaChallenge): Promise<void>
  findByHash(tokenHash: string): Promise<MfaChallenge | null>
  /** Atômico: soma 1 e devolve o total de tentativas. */
  incrementAttempts(id: string): Promise<number>
  /** Atômico: devolve `false` se o desafio já estava usado. */
  markUsed(id: string, at: Date): Promise<boolean>
}
