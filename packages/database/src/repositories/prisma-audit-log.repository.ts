import type { AuditEvent, AuditLog } from '@capricorn/auth'

import type { Prisma, PrismaClient } from '../generated/client.ts'

export class PrismaAuditLog implements AuditLog {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async record(event: AuditEvent): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        ...event,
        metadata: event.metadata as Prisma.InputJsonObject | undefined,
      },
    })
  }
}
