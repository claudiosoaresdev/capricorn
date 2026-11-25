import type { User, UserRepository } from '@capricorn/auth'
import { normalizeEmail } from '@capricorn/auth'

import type { PrismaClient, User as UserRow } from '../generated/client.ts'

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.passwordHash,
    emailVerifiedAt: row.emailVerifiedAt,
    passwordChangedAt: row.passwordChangedAt,
    createdAt: row.createdAt,
  }
}

export class PrismaUserRepository implements UserRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id } })
    return row ? toUser(row) : null
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
    })
    return row ? toUser(row) : null
  }

  async create(user: User): Promise<void> {
    await this.prisma.user.create({
      data: { ...user, email: normalizeEmail(user.email) },
    })
  }

  async update(
    id: string,
    patch: Partial<
      Pick<
        User,
        'name' | 'passwordHash' | 'emailVerifiedAt' | 'passwordChangedAt'
      >
    >,
  ): Promise<void> {
    await this.prisma.user.updateMany({ where: { id }, data: patch })
  }
}
