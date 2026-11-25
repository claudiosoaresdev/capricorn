import type {
  VerificationToken,
  VerificationTokenRepository,
} from '@capricorn/auth'

import type {
  PrismaClient,
  VerificationToken as VerificationTokenRow,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

function toVerificationToken(row: VerificationTokenRow): VerificationToken {
  return {
    id: row.id,
    userId: row.userId,
    purpose: fromPrismaEnum(row.purpose),
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
  }
}

export class PrismaVerificationTokenRepository implements VerificationTokenRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(token: VerificationToken): Promise<void> {
    await this.prisma.verificationToken.create({
      data: { ...token, purpose: toPrismaEnum(token.purpose) },
    })
  }

  async findByHash(tokenHash: string): Promise<VerificationToken | null> {
    const row = await this.prisma.verificationToken.findUnique({
      where: { tokenHash },
    })
    return row ? toVerificationToken(row) : null
  }

  async markUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.verificationToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    })
    return count === 1
  }

  async invalidateActive(
    userId: string,
    purpose: VerificationToken['purpose'],
    at: Date,
  ): Promise<void> {
    await this.prisma.verificationToken.updateMany({
      where: { userId, purpose: toPrismaEnum(purpose), usedAt: null },
      data: { usedAt: at },
    })
  }
}
