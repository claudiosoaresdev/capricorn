import type { PairingCode, PairingCodeRepository } from '@capricorn/auth'

import type {
  PairingCode as PairingCodeRow,
  PrismaClient,
} from '../generated/client.ts'

function toPairingCode(row: PairingCodeRow): PairingCode {
  return {
    id: row.id,
    userId: row.userId,
    originSessionId: row.originSessionId,
    codeHash: row.codeHash,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    createdSessionId: row.createdSessionId,
  }
}

export class PrismaPairingCodeRepository implements PairingCodeRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(code: PairingCode): Promise<void> {
    await this.prisma.pairingCode.create({ data: code })
  }

  async findById(id: string): Promise<PairingCode | null> {
    const row = await this.prisma.pairingCode.findUnique({ where: { id } })
    return row ? toPairingCode(row) : null
  }

  async findByHash(codeHash: string): Promise<PairingCode | null> {
    const row = await this.prisma.pairingCode.findUnique({
      where: { codeHash },
    })
    return row ? toPairingCode(row) : null
  }

  async markUsed(
    id: string,
    at: Date,
    createdSessionId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.pairingCode.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at, createdSessionId },
    })
    return count === 1
  }
}
