import { describe, expect, it } from 'vitest'

import { addDays } from '../../domain/policies.ts'
import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { AcceptInvite } from './accept-invite.use-case.ts'
import { CreateInvite } from './create-invite.use-case.ts'
import { RevokeInvite } from './revoke-invite.use-case.ts'

const DAY_MS = 24 * 60 * 60 * 1000

async function setup(email = 'bia@x.com') {
  const deps = createInMemoryAuthDeps()
  const companyId = await seedCompany(deps)
  const owner = await seedPerson(deps, {
    companyId,
    name: 'Dono',
    role: 'owner',
  })
  deps.companies.projects.set('p1', companyId)
  deps.companies.projects.set('p2', companyId)
  const { inviteId } = await new CreateInvite(deps).execute({
    actor: owner.actor,
    email,
    role: 'admin',
    projectIds: ['p1', 'p2'],
  })
  const token = deps.email.sent[0]?.data.token as string
  deps.audit.events.length = 0
  return {
    deps,
    companyId,
    owner,
    inviteId,
    token,
    useCase: new AcceptInvite(deps),
  }
}

const NEW_USER = { name: 'Bia', password: 'senha-muito-longa' }

describe('AcceptInvite', () => {
  it('sem conta: cria usuário já confirmado, vínculo com projectIds e sessão desktop', async () => {
    const { deps, companyId, inviteId, token, useCase } = await setup()
    const now = deps.clock.now()

    const result = await useCase.execute({
      token,
      newUser: NEW_USER,
      deviceName: '  MacBook da Bia ',
    })

    const user = await deps.users.findByEmail('bia@x.com')
    expect(user).toMatchObject({
      name: 'Bia',
      email: 'bia@x.com',
      passwordHash: 'hashed:senha-muito-longa',
      emailVerifiedAt: now,
    })
    const membership = await deps.memberships.findById(result.membershipId)
    expect(membership).toEqual({
      id: result.membershipId,
      userId: user?.id,
      companyId,
      role: 'admin',
      projectIds: ['p1', 'p2'],
    })
    expect(result.tokens).toBeDefined()
    const session = await deps.sessions.findById(result.tokens?.sessionId ?? '')
    expect(session).toMatchObject({
      userId: user?.id,
      deviceName: 'MacBook da Bia',
      deviceKind: 'desktop',
      createdAt: now,
      absoluteExpiresAt: addDays(now, 90),
    })
    expect(result.tokens?.accessToken).toBe(`access:${user?.id}:${session?.id}`)
    expect((await deps.invites.findById(inviteId))?.acceptedAt).toEqual(now)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: user?.id,
        action: 'auth.signup',
        subjectType: 'user',
        subjectId: user?.id,
        outcome: 'success',
      },
      {
        companyId,
        actorType: 'person',
        actorId: user?.id,
        action: 'invite.accepted',
        subjectType: 'invite',
        subjectId: inviteId,
        outcome: 'success',
        metadata: { membershipId: result.membershipId },
      },
    ])
  })

  it('sem conta: senha fraca → weak_password, convite continua válido', async () => {
    const { deps, inviteId, token, useCase } = await setup()

    await expect(
      useCase.execute({
        token,
        newUser: { name: 'Bia', password: 'curta' },
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'weak_password' })
    expect((await deps.invites.findById(inviteId))?.acceptedAt).toBeNull()
  })

  it('sem conta, mas e-mail já tem conta → exige entrar com a conta', async () => {
    const { deps, token, useCase } = await setup()
    await deps.users.create({
      id: 'u-bia',
      email: 'bia@x.com',
      name: 'Bia',
      passwordHash: 'x',
      emailVerifiedAt: null,
      passwordChangedAt: null,
      createdAt: deps.clock.now(),
    })

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect(deps.memberships.items.size).toBe(1)
  })

  it('com conta de mesmo e-mail: cria só o vínculo, sem sessão', async () => {
    const { deps, companyId, inviteId, token, useCase } = await setup()
    await deps.users.create({
      id: 'u-bia',
      email: 'bia@x.com',
      name: 'Bia',
      passwordHash: 'x',
      emailVerifiedAt: null,
      passwordChangedAt: null,
      createdAt: deps.clock.now(),
    })

    const result = await useCase.execute({ token, userId: 'u-bia' })

    expect(result.tokens).toBeUndefined()
    expect(await deps.memberships.findById(result.membershipId)).toEqual({
      id: result.membershipId,
      userId: 'u-bia',
      companyId,
      role: 'admin',
      projectIds: ['p1', 'p2'],
    })
    expect(deps.sessions.items.size).toBe(0)
    expect((await deps.invites.findById(inviteId))?.acceptedAt).toEqual(
      deps.clock.now(),
    )
  })

  it('com conta de outro e-mail → invite_email_mismatch', async () => {
    const { deps, token, useCase } = await setup()
    const other = await seedPerson(deps, {
      companyId: 'outra',
      name: 'Zed',
      role: 'owner',
    })

    await expect(
      useCase.execute({ token, userId: other.user.id }),
    ).rejects.toMatchObject({ code: 'invite_email_mismatch' })
  })

  it('com conta inexistente → not_found', async () => {
    const { token, useCase } = await setup()

    await expect(
      useCase.execute({ token, userId: 'fantasma' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('aceitar já sendo membro → already_member, sem novo vínculo', async () => {
    const { deps, companyId, inviteId, token, useCase } = await setup()
    // O convite foi emitido antes de a pessoa virar membro por outro caminho.
    const bia = await seedPerson(deps, {
      companyId,
      name: 'Bia',
      role: 'member',
    })
    const before = deps.memberships.items.size

    await expect(
      useCase.execute({ token, userId: bia.user.id }),
    ).rejects.toMatchObject({ code: 'already_member' })
    expect(deps.memberships.items.size).toBe(before)
    expect((await deps.invites.findById(inviteId))?.acceptedAt).toBeNull()
  })

  it('token desconhecido → invalid_token', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({
        token: 'lixo',
        newUser: NEW_USER,
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('convite expira em 7 d', async () => {
    const { deps, token, useCase } = await setup()
    deps.clock.advance(7 * DAY_MS - 1)
    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).resolves.toHaveProperty('membershipId')

    const second = await setup('caio@x.com')
    second.deps.clock.advance(7 * DAY_MS)
    await expect(
      second.useCase.execute({
        token: second.token,
        newUser: NEW_USER,
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('convite revogado → invalid_token', async () => {
    const { deps, owner, inviteId, token, useCase } = await setup()
    await new RevokeInvite(deps).execute({ actor: owner.actor, inviteId })

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('convite já aceito → invalid_token (uso único)', async () => {
    const { token, useCase } = await setup()
    await useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' })

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('reenviar invalida o token anterior', async () => {
    const { deps, owner, token, useCase } = await setup()
    await new CreateInvite(deps).execute({
      actor: owner.actor,
      email: 'bia@x.com',
      role: 'member',
      projectIds: [],
    })

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('corrida: perde o aceite atômico do convite → invalid_token, sem conta nem vínculo novos', async () => {
    const { deps, token, useCase } = await setup()
    const users = deps.users.items.size
    const memberships = deps.memberships.items.size
    deps.invites.markAccepted = () => Promise.resolve(false)

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.users.items.size).toBe(users)
    expect(deps.memberships.items.size).toBe(memberships)
  })

  it('corrida com conta: perde o aceite atômico → invalid_token, sem vínculo novo', async () => {
    const { deps, token, useCase } = await setup()
    const bia = await seedPerson(deps, {
      companyId: 'outra',
      name: 'Bia',
      role: 'owner',
    })
    const memberships = deps.memberships.items.size
    deps.invites.markAccepted = () => Promise.resolve(false)

    await expect(
      useCase.execute({ token, userId: bia.user.id }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.memberships.items.size).toBe(memberships)
  })

  it('corrida: o vínculo foi criado por outro pedido (chave única) → already_member', async () => {
    const { deps, token, useCase } = await setup()
    const bia = await seedPerson(deps, {
      companyId: 'outra',
      name: 'Bia',
      role: 'owner',
    })
    const create = deps.memberships.create.bind(deps.memberships)
    deps.memberships.create = async (membership) => {
      await create({ ...membership, id: 'do-outro-pedido' })
      throw new Error('Unique constraint failed (P2002)')
    }

    await expect(
      useCase.execute({ token, userId: bia.user.id }),
    ).rejects.toMatchObject({ code: 'already_member' })
  })

  it('falha ao criar o vínculo sem vínculo existente → relança o erro', async () => {
    const { deps, token, useCase } = await setup()
    deps.memberships.create = () => Promise.reject(new Error('banco caiu'))

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toThrow('banco caiu')
  })

  it('corrida: a conta do e-mail foi criada por outro pedido → exige entrar com a conta', async () => {
    const { deps, token, useCase } = await setup()
    const create = deps.users.create.bind(deps.users)
    deps.users.create = async (user) => {
      await create({ ...user, id: 'do-outro-pedido' })
      throw new Error('Unique constraint failed (P2002)')
    }

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('falha ao criar a conta sem conta existente → relança o erro', async () => {
    const { deps, token, useCase } = await setup()
    deps.users.create = () => Promise.reject(new Error('banco caiu'))

    await expect(
      useCase.execute({ token, newUser: NEW_USER, deviceName: 'Mac' }),
    ).rejects.toThrow('banco caiu')
  })
})
