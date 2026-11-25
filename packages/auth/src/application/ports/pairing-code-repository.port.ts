import type { PairingCode } from '../../domain/entities.ts'

export interface PairingCodeRepository {
  create(code: PairingCode): Promise<void>
  findById(id: string): Promise<PairingCode | null>
  findByHash(codeHash: string): Promise<PairingCode | null>
  /** Atômico: devolve `false` se o código já estava usado. */
  markUsed(id: string, at: Date, createdSessionId: string): Promise<boolean>
}
