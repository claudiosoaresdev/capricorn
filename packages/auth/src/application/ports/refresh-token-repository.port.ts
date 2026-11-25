import type { RefreshToken } from '../../domain/entities.ts'

export interface RefreshTokenRepository {
  create(token: RefreshToken): Promise<void>
  findByHash(tokenHash: string): Promise<RefreshToken | null>
  /** Atômico: devolve `false` se o token já estava usado. */
  markUsed(id: string, at: Date, replacedById: string): Promise<boolean>
}
