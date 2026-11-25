import { describe, expect, it } from 'vitest'

import type { Session, User } from '../domain/entities.ts'
import { createInMemoryAuthDeps } from './create-in-memory-auth-deps.ts'
import { FakeClock } from './fake-clock.ts'
import {
  InMemoryMembershipRepository,
  InMemoryUserRepository,
} from './in-memory-repositories.ts'

const t0 = new Date('2026-01-01T00:00:00.000Z')

function user(over: Partial<User> = {}): User {
  return {
    id: 'u1',
    email: 'ana@exemplo.com',
    name: 'Ana',
    passwordHash: 'h',
    emailVerifiedAt: null,
    passwordChangedAt: null,
    createdAt: t0,
    ...over,
  }
}

function session(over: Partial<Session> = {}): Session {
  return {
    id: 's1',
    userId: 'u1',
    deviceName: 'Mac',
    deviceKind: 'desktop',
    createdAt: t0,
    lastUsedAt: t0,
    absoluteExpiresAt: new Date(t0.getTime() + 1000),
    revokedAt: null,
    revokedReason: null,
    ...over,
  }
}

describe('fakes em memória', () => {
  it('findByEmail normaliza', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.users.create(user())
    expect((await deps.users.findByEmail(' ANA@Exemplo.com '))?.id).toBe('u1')
  })

  it('sessões: listActiveForUser filtra revogadas e expiradas', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.sessions.create(session({ id: 'ok' }))
    await deps.sessions.create(session({ id: 'rev' }))
    await deps.sessions.create(
      session({ id: 'exp', absoluteExpiresAt: new Date(t0.getTime() - 1) }),
    )
    await deps.sessions.revoke('rev', 'logout', t0)
    const active = await deps.sessions.listActiveForUser('u1', t0)
    expect(active.map((s) => s.id)).toEqual(['ok'])
  })

  it('revokeAllForUser respeita exceptSessionId', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.sessions.create(session({ id: 'a' }))
    await deps.sessions.create(session({ id: 'b' }))
    await deps.sessions.revokeAllForUser('u1', 'others_removed', t0, 'a')
    expect((await deps.sessions.findById('a'))?.revokedAt).toBeNull()
    expect((await deps.sessions.findById('b'))?.revokedReason).toBe(
      'others_removed',
    )
  })

  it('markUsed devolve false na segunda vez', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.refreshTokens.create({
      id: 'r1',
      sessionId: 's1',
      tokenHash: 'h',
      createdAt: t0,
      expiresAt: t0,
      usedAt: null,
      replacedById: null,
    })
    expect(await deps.refreshTokens.markUsed('r1', t0, 'r2')).toBe(true)
    expect(await deps.refreshTokens.markUsed('r1', t0, 'r3')).toBe(false)
    expect((await deps.refreshTokens.findByHash('h'))?.replacedById).toBe('r2')
  })

  it('empresa cria o vínculo owner e countOwners conta', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.users.create(user())
    await deps.companies.createWithOwnerAndCapri({
      company: { id: 'c1', name: 'Acme', createdAt: t0 },
      ownerMembership: {
        id: 'm1',
        userId: 'u1',
        companyId: 'c1',
        role: 'owner',
        projectIds: [],
      },
      capriAgentId: 'a1',
    })
    expect(await deps.memberships.countOwners('c1')).toBe(1)
    expect(
      (await deps.memberships.findByEmailAndCompany('ANA@exemplo.com', 'c1'))
        ?.id,
    ).toBe('m1')
  })

  it('overrides substituem o padrão', () => {
    const clock = new FakeClock(t0)
    const deps = createInMemoryAuthDeps({ clock })
    expect(deps.clock).toBe(clock)
    clock.advance(1000)
    expect(deps.clock.now().getTime()).toBe(t0.getTime() + 1000)
  })

  it('fakes de token e e-mail', async () => {
    const deps = createInMemoryAuthDeps()
    const token = deps.accessTokens.sign({ userId: 'u', sessionId: 's' })
    expect(deps.accessTokens.verify(token)).toEqual({
      userId: 'u',
      sessionId: 's',
    })
    expect(() => deps.accessTokens.verify('lixo')).toThrow()
    await deps.email.sendPasswordChanged('a@b.c', { name: 'Ana' })
    expect(deps.email.sent[0]?.kind).toBe('password_changed')
    expect(
      await deps.passwords.verify('x', await deps.passwords.hash('x')),
    ).toBe(true)
  })

  it('listActiveForUser exclui sessão com absoluteExpiresAt === now', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.sessions.create(session({ absoluteExpiresAt: t0 }))
    expect(await deps.sessions.listActiveForUser('u1', t0)).toEqual([])
  })

  it('leituras devolvem cópias', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.memberships.create({
      id: 'm1',
      userId: 'u1',
      companyId: 'c1',
      role: 'member',
      projectIds: ['p1'],
    })
    const found = await deps.memberships.findById('m1')
    found!.role = 'owner'
    found!.projectIds.push('p2')
    const again = await deps.memberships.findById('m1')
    expect(again?.role).toBe('member')
    expect(again?.projectIds).toEqual(['p1'])
    const [listed] = await deps.memberships.listForUser('u1')
    listed!.projectIds.push('p3')
    expect((await deps.memberships.findById('m1'))?.projectIds).toEqual(['p1'])
  })

  it('overrides mantêm a fiação: memberships usa o users substituído', async () => {
    const other = new InMemoryUserRepository()
    await other.create(user())
    const deps = createInMemoryAuthDeps({ users: other })
    await deps.memberships.create({
      id: 'm1',
      userId: 'u1',
      companyId: 'c1',
      role: 'member',
      projectIds: [],
    })
    expect(
      (await deps.memberships.findByEmailAndCompany('ana@exemplo.com', 'c1'))
        ?.id,
    ).toBe('m1')
  })

  it('overrides mantêm a fiação: companies usa o memberships substituído', async () => {
    const memberships = new InMemoryMembershipRepository(
      new InMemoryUserRepository(),
    )
    const deps = createInMemoryAuthDeps({ memberships })
    await deps.companies.createWithOwnerAndCapri({
      company: { id: 'c1', name: 'Acme', createdAt: t0 },
      ownerMembership: {
        id: 'm1',
        userId: 'u1',
        companyId: 'c1',
        role: 'owner',
        projectIds: [],
      },
      capriAgentId: 'a1',
    })
    expect(await memberships.countOwners('c1')).toBe(1)
  })
})
