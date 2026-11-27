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

describe('PrismaAuditLog.listBySubject', () => {
  const event = (overrides: Partial<Parameters<typeof audit.record>[0]> = {}) =>
    audit.record({
      companyId: 'company-acme',
      actorType: 'person',
      actorId: 'user-ana',
      action: 'agent.renamed',
      subjectType: 'Agent',
      subjectId: 'agent-1',
      outcome: 'success',
      ...overrides,
    })

  it('lists the events of the subject in the company, newest first, up to limit', async () => {
    await prisma.auditEvent.create({
      data: {
        companyId: 'company-acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'agent.hired',
        subjectType: 'Agent',
        subjectId: 'agent-1',
        outcome: 'success',
        metadata: { roleId: 'technology.qa' },
        createdAt: new Date('2026-11-01T00:00:00Z'),
      },
    })
    await prisma.auditEvent.create({
      data: {
        companyId: 'company-acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'agent.renamed',
        subjectType: 'Agent',
        subjectId: 'agent-1',
        outcome: 'success',
        createdAt: new Date('2026-11-02T00:00:00Z'),
      },
    })
    await event({ subjectId: 'agent-2' })
    await event({ companyId: 'company-beta' })
    await event({ subjectType: 'Project' })

    const all = await audit.listBySubject(
      'company-acme',
      'Agent',
      'agent-1',
      10,
    )
    const one = await audit.listBySubject('company-acme', 'Agent', 'agent-1', 1)

    expect(all).toStrictEqual([
      {
        id: expect.any(String),
        actorType: 'person',
        actorId: 'user-ana',
        action: 'agent.renamed',
        outcome: 'success',
        metadata: null,
        createdAt: new Date('2026-11-02T00:00:00Z'),
      },
      {
        id: expect.any(String),
        actorType: 'person',
        actorId: 'user-ana',
        action: 'agent.hired',
        outcome: 'success',
        metadata: { roleId: 'technology.qa' },
        createdAt: new Date('2026-11-01T00:00:00Z'),
      },
    ])
    expect(one.map((e) => e.action)).toStrictEqual(['agent.renamed'])
  })
})
