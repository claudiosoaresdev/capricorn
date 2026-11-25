import type { LoginCode, LoginCodeRepository } from '@capricorn/auth'

import type {
  LoginCode as LoginCodeRow,
  PrismaClient,
} from '../generated/client.ts'

function toLoginCode(row: LoginCodeRow): LoginCode {
  return {
    id: row.id,
    userId: row.userId,
    codeHash: row.codeHash,
    expiresAt: row.expiresAt,
    attempts: row.attempts,
    usedAt: row.usedAt,
  }
}

export class PrismaLoginCodeRepository implements LoginCodeRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(code: LoginCode): Promise<void> {
    await this.prisma.loginCode.create({ data: code })
  }

  async findActiveForUser(
    userId: string,
    now: Date,
  ): Promise<LoginCode | null> {
    const row = await this.prisma.loginCode.findFirst({
      where: { userId, usedAt: null, expiresAt: { gt: now } },
      orderBy: { expiresAt: 'desc' },
    })
    return row ? toLoginCode(row) : null
  }

  /** `UPDATE ... SET attempts = attempts + 1 RETURNING attempts`: cada chamada vê o seu total. */
  async incrementAttempts(id: string): Promise<number> {
    const [row] = await this.prisma.loginCode.updateManyAndReturn({
      where: { id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    })
    return row?.attempts ?? 0
  }

  async markUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.loginCode.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    })
    return count === 1
  }

  async invalidateActive(userId: string, at: Date): Promise<void> {
    await this.prisma.loginCode.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: at },
    })
  }
}
