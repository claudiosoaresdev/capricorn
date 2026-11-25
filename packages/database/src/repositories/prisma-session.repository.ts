import type {
  Session,
  SessionRepository,
  SessionRevokedReason,
} from '@capricorn/auth'

import type {
  PrismaClient,
  Session as SessionRow,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    userId: row.userId,
    deviceName: row.deviceName,
    deviceKind: fromPrismaEnum(row.deviceKind),
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    absoluteExpiresAt: row.absoluteExpiresAt,
    revokedAt: row.revokedAt,
    // a coluna é texto livre; só o domínio grava nela
    revokedReason: row.revokedReason as SessionRevokedReason | null,
  }
}

export class PrismaSessionRepository implements SessionRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(session: Session): Promise<void> {
    await this.prisma.session.create({
      data: { ...session, deviceKind: toPrismaEnum(session.deviceKind) },
    })
  }

  async findById(id: string): Promise<Session | null> {
    const row = await this.prisma.session.findUnique({ where: { id } })
    return row ? toSession(row) : null
  }

  async touch(id: string, at: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id },
      data: { lastUsedAt: at },
    })
  }

  async revoke(
    id: string,
    reason: SessionRevokedReason,
    at: Date,
  ): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason },
    })
  }

  async revokeAllForUser(
    userId: string,
    reason: SessionRevokedReason,
    at: Date,
    exceptSessionId?: string,
  ): Promise<void> {
    await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId === undefined
          ? {}
          : { id: { not: exceptSessionId } }),
      },
      data: { revokedAt: at, revokedReason: reason },
    })
  }

  async listActiveForUser(userId: string, now: Date): Promise<Session[]> {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, absoluteExpiresAt: { gt: now } },
      orderBy: { createdAt: 'asc' },
    })
    return rows.map(toSession)
  }

  async rename(id: string, deviceName: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id },
      data: { deviceName },
    })
  }
}
