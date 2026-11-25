import type { TwoFactor, TwoFactorRepository } from '@capricorn/auth'

import type {
  PrismaClient,
  TwoFactor as TwoFactorRow,
} from '../generated/client.ts'

function toTwoFactor(row: TwoFactorRow): TwoFactor {
  return {
    userId: row.userId,
    secretEncrypted: row.secretEncrypted,
    enabledAt: row.enabledAt,
    lastUsedStep: row.lastUsedStep,
    createdAt: row.createdAt,
  }
}

export class PrismaTwoFactorRepository implements TwoFactorRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async findByUser(userId: string): Promise<TwoFactor | null> {
    const row = await this.prisma.twoFactor.findUnique({ where: { userId } })
    return row ? toTwoFactor(row) : null
  }

  /** Trocar o segredo recomeça o setup: volta a pendente, sem passo usado. */
  async upsertPending(userId: string, secretEncrypted: string): Promise<void> {
    await this.prisma.twoFactor.upsert({
      where: { userId },
      create: { userId, secretEncrypted },
      update: {
        secretEncrypted,
        enabledAt: null,
        lastUsedStep: null,
        createdAt: new Date(),
      },
    })
  }

  /** UPDATE condicionado a `enabledAt` nulo: o envio duplo não liga (nem gera códigos) duas vezes. */
  async enable(userId: string, at: Date, step: number): Promise<boolean> {
    const { count } = await this.prisma.twoFactor.updateMany({
      where: { userId, enabledAt: null },
      data: { enabledAt: at, lastUsedStep: step },
    })
    return count === 1
  }

  /** UPDATE condicionado a `lastUsedStep` menor: o mesmo código TOTP não passa duas vezes. */
  async setLastUsedStep(userId: string, step: number): Promise<boolean> {
    const { count } = await this.prisma.twoFactor.updateMany({
      where: {
        userId,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
      },
      data: { lastUsedStep: step },
    })
    return count === 1
  }

  async remove(userId: string): Promise<void> {
    await this.prisma.twoFactor.deleteMany({ where: { userId } })
  }
}
