import type { RecoveryCode, RecoveryCodeRepository } from '@capricorn/auth'

import type {
  PrismaClient,
  RecoveryCode as RecoveryCodeRow,
} from '../generated/client.ts'

function toRecoveryCode(row: RecoveryCodeRow): RecoveryCode {
  return {
    id: row.id,
    userId: row.userId,
    codeHash: row.codeHash,
    usedAt: row.usedAt,
  }
}

export class PrismaRecoveryCodeRepository implements RecoveryCodeRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  /** Apaga e grava numa transação: se a gravação falha, os códigos antigos continuam valendo. */
  async replaceAll(userId: string, hashes: string[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: hashes.map((codeHash) => ({ userId, codeHash })),
      }),
    ])
  }

  async findUnused(
    userId: string,
    codeHash: string,
  ): Promise<RecoveryCode | null> {
    const row = await this.prisma.recoveryCode.findFirst({
      where: { userId, codeHash, usedAt: null },
    })
    return row ? toRecoveryCode(row) : null
  }

  async markUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.recoveryCode.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    })
    return count === 1
  }

  countUnused(userId: string): Promise<number> {
    return this.prisma.recoveryCode.count({ where: { userId, usedAt: null } })
  }
}
