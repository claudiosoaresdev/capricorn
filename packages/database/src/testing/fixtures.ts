import type { Company, Membership, Session, User } from '@capricorn/auth'

import type { PrismaClient } from '../generated/client.ts'

export const NOW = new Date('2026-11-25T12:00:00.000Z')

export function minutesFrom(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000)
}

export function aUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-ana',
    email: 'ana@exemplo.com',
    name: 'Ana',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    passwordChangedAt: null,
    createdAt: NOW,
    ...overrides,
  }
}

export function aCompany(overrides: Partial<Company> = {}): Company {
  return { id: 'company-acme', name: 'Acme', createdAt: NOW, ...overrides }
}

export function aMembership(overrides: Partial<Membership> = {}): Membership {
  return {
    id: 'membership-ana',
    userId: 'user-ana',
    companyId: 'company-acme',
    role: 'owner',
    projectIds: [],
    ...overrides,
  }
}

export function aSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    userId: 'user-ana',
    deviceName: 'MacBook',
    deviceKind: 'desktop',
    createdAt: NOW,
    lastUsedAt: NOW,
    absoluteExpiresAt: minutesFrom(NOW, 60 * 24 * 90),
    revokedAt: null,
    revokedReason: null,
    ...overrides,
  }
}

/** Grava pessoa (e empresa) direto pelo Prisma, para os specs que só precisam das chaves estrangeiras. */
export async function seedUser(
  prisma: PrismaClient,
  overrides: Partial<User> = {},
): Promise<User> {
  const user = aUser(overrides)
  await prisma.user.create({ data: user })
  return user
}

export async function seedCompany(
  prisma: PrismaClient,
  overrides: Partial<Company> = {},
): Promise<Company> {
  const company = aCompany(overrides)
  await prisma.company.create({ data: company })
  return company
}

export async function seedSession(
  prisma: PrismaClient,
  overrides: Partial<Session> = {},
): Promise<Session> {
  const session = aSession(overrides)
  await prisma.session.create({
    data: {
      ...session,
      deviceKind: session.deviceKind === 'desktop' ? 'DESKTOP' : 'MOBILE',
    },
  })
  return session
}

/** Empresa, pessoa, sessão desktop, projeto e agente: as chaves estrangeiras dos specs de agentes. */
export async function seedAgentWorld(prisma: PrismaClient): Promise<{
  companyId: string
  userId: string
  sessionId: string
  projectId: string
  agentId: string
}> {
  const company = await seedCompany(prisma)
  const user = await seedUser(prisma)
  const session = await seedSession(prisma)
  await prisma.project.create({
    data: { id: 'project-1', companyId: company.id, name: 'Site' },
  })
  await prisma.agent.create({
    data: { id: 'agent-1', companyId: company.id, name: 'Zé', nameKey: 'zé' },
  })
  return {
    companyId: company.id,
    userId: user.id,
    sessionId: session.id,
    projectId: 'project-1',
    agentId: 'agent-1',
  }
}
