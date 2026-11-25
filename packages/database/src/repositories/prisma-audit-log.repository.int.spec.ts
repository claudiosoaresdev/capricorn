import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaAuditLog } from './prisma-audit-log.repository.ts'

const prisma = createTestPrisma()
const audit = new PrismaAuditLog(prisma)

beforeEach(() => truncateAll(prisma))
afterAll(() => prisma.$disconnect())

describe('PrismaAuditLog', () => {
  it('grava o evento completo', async () => {
    await audit.record({
      companyId: 'company-acme',
      actorType: 'person',
      actorId: 'user-ana',
      action: 'invite.created',
      subjectType: 'invite',
      subjectId: 'inv-1',
      outcome: 'success',
      metadata: { role: 'member', projectIds: ['p-1'] },
      ip: '127.0.0.1',
    })

    const [event] = await prisma.auditEvent.findMany()
    expect(event).toMatchObject({
      companyId: 'company-acme',
      actorType: 'person',
      actorId: 'user-ana',
      action: 'invite.created',
      subjectType: 'invite',
      subjectId: 'inv-1',
      outcome: 'success',
      metadata: { role: 'member', projectIds: ['p-1'] },
      ip: '127.0.0.1',
    })
  })

  it('grava evento só da conta, sem campos opcionais', async () => {
    await audit.record({
      actorType: 'system',
      action: 'auth.refresh_reuse',
      outcome: 'denied',
    })

    const [event] = await prisma.auditEvent.findMany()
    expect(event).toMatchObject({
      companyId: null,
      actorId: null,
      subjectType: null,
      subjectId: null,
      metadata: null,
      ip: null,
    })
  })
})
