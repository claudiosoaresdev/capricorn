import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import type { LoginCodeRepository } from '../ports/login-code-repository.port.ts'
import { RequestLoginCode } from './request-login-code.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { VerifyLoginCode } from './verify-login-code.use-case.ts'

async function seed(deps: AuthDeps) {
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  await new RequestLoginCode(deps).execute({
    email: 'ana@x.com',
    deviceName: 'Mac',
  })
}

async function setup() {
  const deps = createInMemoryAuthDeps()
  await seed(deps)
  deps.audit.events.length = 0
  return { deps, useCase: new VerifyLoginCode(deps) }
}

const input = (code: string) => ({
  email: ' Ana@X.com ',
  code,
  deviceName: ' Mac da Ana ',
})

describe('VerifyLoginCode', () => {
  it('código certo sem duas etapas devolve TokenPair e audita success', async () => {
    const { deps, useCase } = await setup()

    const pair = expectTokenPair(await useCase.execute(input('000001')))

    const session = await deps.sessions.findById(pair.sessionId)
    expect(session).toMatchObject({
      userId: 'id-1',
      deviceName: 'Mac da Ana',
      deviceKind: 'desktop',
    })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
        metadata: { method: 'email_code' },
        ip: undefined,
      },
    ])
  })

  it('código certo com duas etapas devolve MfaChallengeResult e audita asked', async () => {
    const { deps, useCase } = await setup()
    await deps.twoFactors.upsertPending('id-1', 'plain:SECRET')
    await deps.twoFactors.enable('id-1', deps.clock.now(), 1)

    const result = await useCase.execute({ ...input('000001'), ip: '1.2.3.4' })

    expect(result).toMatchObject({ mfaRequired: true, expiresIn: 300 })
    expect(deps.sessions.items.size).toBe(0)
    expect([...deps.mfaChallenges.items.values()][0]?.method).toBe('email_code')
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        outcome: 'asked',
        metadata: { method: 'email_code', reason: 'mfa_required' },
        ip: '1.2.3.4',
      },
    ])
  })

  it('código certo confirma o e-mail se não estava confirmado', async () => {
    const { deps, useCase } = await setup()
    expect((await deps.users.findById('id-1'))?.emailVerifiedAt).toBeNull()
    const now = deps.clock.now()

    await useCase.execute(input('000001'))

    expect((await deps.users.findById('id-1'))?.emailVerifiedAt).toEqual(now)
  })

  it('não mexe no e-mail já confirmado', async () => {
    const { deps, useCase } = await setup()
    const earlier = new Date('2025-06-01T00:00:00.000Z')
    await deps.users.update('id-1', { emailVerifiedAt: earlier })
    deps.clock.advance(60_000)

    await useCase.execute(input('000001'))

    expect((await deps.users.findById('id-1'))?.emailVerifiedAt).toEqual(
      earlier,
    )
  })

  it('código errado → invalid_code e audita denied', async () => {
    const { deps, useCase } = await setup()

    await expect(useCase.execute(input('999999'))).rejects.toMatchObject({
      code: 'invalid_code',
    })

    expect(deps.sessions.items.size).toBe(0)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        outcome: 'denied',
        metadata: { method: 'email_code', reason: 'invalid_code' },
        ip: undefined,
      },
    ])
  })

  it('e-mail inexistente → invalid_code (mesma resposta do código errado)', async () => {
    const { deps, useCase } = await setup()
    const wrong = await useCase
      .execute(input('999999'))
      .catch((e: unknown) => e)
    deps.audit.events.length = 0

    const unknown = await useCase
      .execute({ email: 'ninguem@x.com', code: '000001', deviceName: 'Mac' })
      .catch((e: unknown) => e)

    expect(unknown).toEqual(wrong)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        action: 'auth.login',
        outcome: 'denied',
        metadata: { method: 'email_code', reason: 'invalid_code' },
        ip: undefined,
      },
    ])
  })

  it('sem código ativo → invalid_code', async () => {
    const { deps, useCase } = await setup()
    await deps.loginCodes.invalidateActive('id-1', deps.clock.now())

    await expect(useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
  })

  it('código vale 10 min', async () => {
    const early = await setup()
    early.deps.clock.advance(10 * 60_000 - 1000)
    expect(
      expectTokenPair(await early.useCase.execute(input('000001'))).sessionId,
    ).toBeDefined()

    const late = await setup()
    late.deps.clock.advance(10 * 60_000)
    await expect(late.useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
  })

  it('código é uso único', async () => {
    const { useCase } = await setup()
    await useCase.execute(input('000001'))

    await expect(useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
  })

  it('pedido novo invalida o código anterior', async () => {
    const { deps, useCase } = await setup()
    await new RequestLoginCode(deps).execute({
      email: 'ana@x.com',
      deviceName: 'Mac',
    })

    await expect(useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
    expect(
      expectTokenPair(await useCase.execute(input('000002'))).sessionId,
    ).toBeDefined()
  })

  it('5 erros invalidam o código: o certo depois deles também falha', async () => {
    const { useCase } = await setup()
    for (let i = 0; i < 5; i += 1) {
      await expect(useCase.execute(input('999999'))).rejects.toMatchObject({
        code: 'invalid_code',
      })
    }

    await expect(useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
  })

  it('4 erros e o certo na quinta tentativa ainda entra', async () => {
    const { useCase } = await setup()
    for (let i = 0; i < 4; i += 1) {
      await expect(useCase.execute(input('999999'))).rejects.toMatchObject({
        code: 'invalid_code',
      })
    }

    expect(
      expectTokenPair(await useCase.execute(input('000001'))).sessionId,
    ).toBeDefined()
  })

  it('markUsed devolvendo false (corrida) → invalid_code, sem sessão', async () => {
    const base = createInMemoryAuthDeps()
    const racing: LoginCodeRepository = {
      create: (c) => base.loginCodes.create(c),
      findActiveForUser: (u, n) => base.loginCodes.findActiveForUser(u, n),
      incrementAttempts: (id) => base.loginCodes.incrementAttempts(id),
      invalidateActive: (u, a) => base.loginCodes.invalidateActive(u, a),
      markUsed: () => Promise.resolve(false),
    }
    const deps = createInMemoryAuthDeps({ loginCodes: racing })
    await seed(deps)
    const useCase = new VerifyLoginCode(deps)

    await expect(useCase.execute(input('000001'))).rejects.toMatchObject({
      code: 'invalid_code',
    })
    expect(deps.sessions.items.size).toBe(0)
  })
})
