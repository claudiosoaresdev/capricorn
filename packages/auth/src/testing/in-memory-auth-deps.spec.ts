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

  it('códigos por e-mail: ativo, tentativas, uso único e invalidação', async () => {
    const deps = createInMemoryAuthDeps()
    const code = {
      userId: 'u1',
      codeHash: 'h',
      expiresAt: new Date(t0.getTime() + 1000),
      attempts: 0,
      usedAt: null,
    }
    await deps.loginCodes.create({ ...code, id: 'old' })
    await deps.loginCodes.create({ ...code, id: 'expired', expiresAt: t0 })
    await deps.loginCodes.create({ ...code, id: 'bia', userId: 'u2' })
    expect((await deps.loginCodes.findActiveForUser('u1', t0))?.id).toBe('old')
    expect(await deps.loginCodes.incrementAttempts('old')).toBe(1)
    expect(await deps.loginCodes.incrementAttempts('old')).toBe(2)
    await deps.loginCodes.invalidateActive('u1', t0)
    expect(await deps.loginCodes.findActiveForUser('u1', t0)).toBeNull()
    expect(await deps.loginCodes.markUsed('old', t0)).toBe(false)
    expect((await deps.loginCodes.findActiveForUser('u2', t0))?.id).toBe('bia')
    expect(await deps.loginCodes.markUsed('bia', t0)).toBe(true)
    expect(await deps.loginCodes.markUsed('bia', t0)).toBe(false)
  })

  it('duas etapas: pendente, ligar e lastUsedStep só sobe', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.twoFactors.upsertPending('u1', 'cifra')
    expect(await deps.twoFactors.findByUser('u1')).toEqual({
      userId: 'u1',
      secretEncrypted: 'cifra',
      enabledAt: null,
      lastUsedStep: null,
      createdAt: deps.clock.now(),
    })
    expect(await deps.twoFactors.setLastUsedStep('u1', 5)).toBe(true)
    await deps.twoFactors.enable('u1', t0, 10)
    expect(await deps.twoFactors.findByUser('u1')).toMatchObject({
      enabledAt: t0,
      lastUsedStep: 10,
    })
    expect(await deps.twoFactors.setLastUsedStep('u1', 10)).toBe(false)
    expect(await deps.twoFactors.setLastUsedStep('u1', 9)).toBe(false)
    expect(await deps.twoFactors.setLastUsedStep('u1', 11)).toBe(true)
    expect(await deps.twoFactors.setLastUsedStep('nada', 1)).toBe(false)
    await deps.twoFactors.remove('u1')
    expect(await deps.twoFactors.findByUser('u1')).toBeNull()
  })

  it('códigos de recuperação: replaceAll troca o conjunto e markUsed é uso único', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.recoveryCodes.replaceAll('u1', ['a', 'b'])
    await deps.recoveryCodes.replaceAll('u2', ['a'])
    const found = await deps.recoveryCodes.findUnused('u1', 'a')
    expect(found).toMatchObject({ userId: 'u1', codeHash: 'a', usedAt: null })
    expect(await deps.recoveryCodes.markUsed(found!.id, t0)).toBe(true)
    expect(await deps.recoveryCodes.markUsed(found!.id, t0)).toBe(false)
    expect(await deps.recoveryCodes.findUnused('u1', 'a')).toBeNull()
    expect(await deps.recoveryCodes.countUnused('u1')).toBe(1)
    await deps.recoveryCodes.replaceAll('u1', ['c', 'd', 'e'])
    expect(await deps.recoveryCodes.findUnused('u1', 'b')).toBeNull()
    expect(await deps.recoveryCodes.countUnused('u1')).toBe(3)
    expect(await deps.recoveryCodes.countUnused('u2')).toBe(1)
  })

  it('desafios de duas etapas: tentativas e uso único', async () => {
    const deps = createInMemoryAuthDeps()
    await deps.mfaChallenges.create({
      id: 'c1',
      userId: 'u1',
      tokenHash: 'h',
      method: 'password',
      expiresAt: t0,
      attempts: 0,
      usedAt: null,
    })
    expect(await deps.mfaChallenges.incrementAttempts('c1')).toBe(1)
    expect(await deps.mfaChallenges.incrementAttempts('c1')).toBe(2)
    expect(await deps.mfaChallenges.markUsed('c1', t0)).toBe(true)
    expect(await deps.mfaChallenges.markUsed('c1', t0)).toBe(false)
    expect(await deps.mfaChallenges.findByHash('h')).toMatchObject({
      attempts: 2,
      usedAt: t0,
    })
    expect(await deps.mfaChallenges.findByHash('outro')).toBeNull()
  })

  it('fakes de código, TOTP e cifra', () => {
    const deps = createInMemoryAuthDeps()
    expect(deps.oneTimeCodes.generate()).toMatch(/^\d{6}$/)
    expect(deps.codeDigest.digest('123456')).not.toBe('123456')
    expect(deps.totp.verify('s', '123456', t0)).toBe(1)
    expect(deps.totp.verify('s', '654321', t0)).toBe(2)
    expect(deps.totp.verify('s', '000000', t0)).toBeNull()
    expect(deps.secretCipher.decrypt(deps.secretCipher.encrypt('s'))).toBe('s')
    const codes = deps.recoveryCodeGenerator.generate(10)
    expect(new Set(codes).size).toBe(10)
  })

  it('updateRoleUnlessLastOwner/removeUnlessLastOwner recusam deixar a empresa sem Dono', async () => {
    const deps = createInMemoryAuthDeps()
    const { memberships } = deps
    const base = { companyId: 'c1', projectIds: [] }
    await memberships.create({ ...base, id: 'o1', userId: 'u1', role: 'owner' })
    await memberships.create({ ...base, id: 'o2', userId: 'u2', role: 'owner' })
    await memberships.create({
      ...base,
      id: 'm1',
      userId: 'u3',
      role: 'member',
    })

    expect(await memberships.updateRoleUnlessLastOwner('o1', 'admin')).toBe(
      true,
    )
    expect(await memberships.updateRoleUnlessLastOwner('o2', 'member')).toBe(
      false,
    )
    expect(await memberships.removeUnlessLastOwner('o2')).toBe(false)
    expect(await memberships.updateRoleUnlessLastOwner('o2', 'owner')).toBe(
      true,
    )
    expect(await memberships.updateRoleUnlessLastOwner('m1', 'admin')).toBe(
      true,
    )
    expect(await memberships.removeUnlessLastOwner('m1')).toBe(true)
    expect(await memberships.updateRoleUnlessLastOwner('x', 'admin')).toBe(true)
    expect(await memberships.removeUnlessLastOwner('x')).toBe(true)
    expect((await memberships.findById('o1'))?.role).toBe('admin')
    expect((await memberships.findById('o2'))?.role).toBe('owner')
    expect(await memberships.findById('m1')).toBeNull()
  })
})
