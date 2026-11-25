import type { RecoveryCode } from '../../domain/entities.ts'

export interface RecoveryCodeRepository {
  /** Apaga os códigos da pessoa e grava os novos hashes. */
  replaceAll(userId: string, hashes: string[]): Promise<void>
  findUnused(userId: string, codeHash: string): Promise<RecoveryCode | null>
  /** Atômico: devolve `false` se o código já estava usado. */
  markUsed(id: string, at: Date): Promise<boolean>
  countUnused(userId: string): Promise<number>
}
