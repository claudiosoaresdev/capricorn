import type { MfaChallenge, MfaChallengeRepository } from '@capricorn/auth'

import type {
  MfaChallenge as MfaChallengeRow,
  PrismaClient,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

function toMfaChallenge(row: MfaChallengeRow): MfaChallenge {
  return {
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    method: fromPrismaEnum(row.method),
    expiresAt: row.expiresAt,
    attempts: row.attempts,
    usedAt: row.usedAt,
  }
}

export class PrismaMfaChallengeRepository implements MfaChallengeRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(challenge: MfaChallenge): Promise<void> {
    await this.prisma.mfaChallenge.create({
      data: { ...challenge, method: toPrismaEnum(challenge.method) },
    })
  }

  async findByHash(tokenHash: string): Promise<MfaChallenge | null> {
    const row = await this.prisma.mfaChallenge.findUnique({
      where: { tokenHash },
    })
    return row ? toMfaChallenge(row) : null
  }

  async incrementAttempts(id: string): Promise<number> {
    const [row] = await this.prisma.mfaChallenge.updateManyAndReturn({
      where: { id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    })
    return row?.attempts ?? 0
  }

  async markUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.mfaChallenge.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    })
    return count === 1
  }
}
