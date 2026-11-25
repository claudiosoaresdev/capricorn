import type { LoginCode } from '../../domain/entities.ts'

export interface LoginCodeRepository {
  create(code: LoginCode): Promise<void>
  /** Código não usado e não expirado da pessoa (o mais recente, se houver mais de um). */
  findActiveForUser(userId: string, now: Date): Promise<LoginCode | null>
  /** Atômico: soma 1 e devolve o total de tentativas. */
  incrementAttempts(id: string): Promise<number>
  /** Atômico: devolve `false` se o código já estava usado. */
  markUsed(id: string, at: Date): Promise<boolean>
  /** Marca como usados todos os códigos ainda não usados da pessoa. */
  invalidateActive(userId: string, at: Date): Promise<void>
}
