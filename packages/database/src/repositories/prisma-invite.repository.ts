import type { Invite, InviteRepository } from '@capricorn/auth'
import { normalizeEmail } from '@capricorn/auth'

import type { Invite as InviteRow, PrismaClient } from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

function toInvite(row: InviteRow): Invite {
  return {
    id: row.id,
    companyId: row.companyId,
    email: row.email,
    // convite só é criado como ADMIN ou MEMBER
    role: fromPrismaEnum(row.role) as Invite['role'],
    projectIds: row.projectIds,
    tokenHash: row.tokenHash,
    invitedById: row.invitedById,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
  }
}

export class PrismaInviteRepository implements InviteRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(invite: Invite): Promise<void> {
    await this.prisma.invite.create({
      data: {
        ...invite,
        email: normalizeEmail(invite.email),
        role: toPrismaEnum(invite.role),
      },
    })
  }

  async findById(id: string): Promise<Invite | null> {
    const row = await this.prisma.invite.findUnique({ where: { id } })
    return row ? toInvite(row) : null
  }

  async findByHash(tokenHash: string): Promise<Invite | null> {
    const row = await this.prisma.invite.findUnique({ where: { tokenHash } })
    return row ? toInvite(row) : null
  }

  async listPending(companyId: string, now: Date): Promise<Invite[]> {
    const rows = await this.prisma.invite.findMany({
      where: {
        companyId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { expiresAt: 'asc' },
    })
    return rows.map(toInvite)
  }

  async revoke(id: string, at: Date): Promise<void> {
    await this.prisma.invite.updateMany({
      where: { id },
      data: { revokedAt: at },
    })
  }

  /** Condicionado a não aceito e não revogado: duas aceitações simultâneas gravam uma vez só. */
  async markAccepted(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.invite.updateMany({
      where: { id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: at },
    })
    return count === 1
  }

  async invalidatePending(
    companyId: string,
    email: string,
    at: Date,
  ): Promise<void> {
    await this.prisma.invite.updateMany({
      where: {
        companyId,
        email: normalizeEmail(email),
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: at },
    })
  }
}
