import type { TwoFactor } from '../../domain/entities.ts'

export interface TwoFactorRepository {
  findByUser(userId: string): Promise<TwoFactor | null>
  /** Grava (ou troca) o segredo cifrado como pendente: `enabledAt` e `lastUsedStep` voltam a `null`. */
  upsertPending(userId: string, secretEncrypted: string): Promise<void>
  /** Atômico: só liga se ainda estiver pendente (`enabledAt` nulo); devolve `false` se não ligou. */
  enable(userId: string, at: Date, step: number): Promise<boolean>
  /** Atômico: só grava se `step` for maior que o atual; devolve `false` se não for (repetição). */
  setLastUsedStep(userId: string, step: number): Promise<boolean>
  remove(userId: string): Promise<void>
}
