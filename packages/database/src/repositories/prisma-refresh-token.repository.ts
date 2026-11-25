import type { RefreshToken, RefreshTokenRepository } from '@capricorn/auth'

import type {
  PrismaClient,
  RefreshToken as RefreshTokenRow,
} from '../generated/client.ts'

function toRefreshToken(row: RefreshTokenRow): RefreshToken {
  return {
    id: row.id,
    sessionId: row.sessionId,
    tokenHash: row.tokenHash,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    replacedById: row.replacedById,
  }
}

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(token: RefreshToken): Promise<void> {
    await this.prisma.refreshToken.create({ data: token })
  }

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    })
    return row ? toRefreshToken(row) : null
  }

  /** Um único UPDATE condicionado a `usedAt IS NULL`: só uma de duas chamadas simultâneas vence. */
  async markUsed(id: string, at: Date, replacedById: string): Promise<boolean> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at, replacedById },
    })
    return count === 1
  }
}
