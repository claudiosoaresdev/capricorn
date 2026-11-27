import type { AuditEvent, AuditLog } from '@capricorn/auth'

import type { Prisma, PrismaClient } from '../generated/client.ts'

/** Um evento de auditoria como a leitura devolve. */
export type AuditEventRecord = {
  id: string
  actorType: AuditEvent['actorType']
  actorId: string | null
  action: string
  outcome: AuditEvent['outcome']
  metadata: Record<string, unknown> | null
  createdAt: Date
}

/** Leitura da auditoria: os eventos de um sujeito (ex.: a linha do tempo de um agente). */
export interface AuditEventRepository {
  /** Os eventos de (`subjectType`, `subjectId`) na empresa, do mais novo para o mais antigo, até `limit`. */
  listBySubject(
    companyId: string,
    subjectType: string,
    subjectId: string,
    limit: number,
  ): Promise<AuditEventRecord[]>
}

export class PrismaAuditLog implements AuditLog, AuditEventRepository {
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

  async listBySubject(
    companyId: string,
    subjectType: string,
    subjectId: string,
    limit: number,
  ): Promise<AuditEventRecord[]> {
    const rows = await this.prisma.auditEvent.findMany({
      where: { companyId, subjectType, subjectId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        actorType: true,
        actorId: true,
        action: true,
        outcome: true,
        metadata: true,
        createdAt: true,
      },
    })
    // as colunas são texto livre e Json: o que se grava passa pelo tipo de `record`
    return rows.map((row) => ({
      ...row,
      actorType: row.actorType as AuditEventRecord['actorType'],
      outcome: row.outcome as AuditEventRecord['outcome'],
      metadata: row.metadata as AuditEventRecord['metadata'],
    }))
  }
}
