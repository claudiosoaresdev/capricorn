import { describe, expect, it, vi } from 'vitest'

import { addDays } from '../../domain/policies.ts'
import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const PASSWORD = 'senha-muito-longa'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: PASSWORD,
  })
  deps.audit.events.length = 0
  return { deps, useCase: new Login(deps) }
}

describe('Login', () => {
  it('login certo cria sessão desktop com teto de 90 d e devolve par', async () => {
    const { deps, useCase } = await setup()
    const now = deps.clock.now()

    const pair = expectTokenPair(
      await useCase.execute({
        email: ' Ana@X.com ',
        password: PASSWORD,
        deviceName: 'MacBook da Ana',
      }),
    )

    const session = await deps.sessions.findById(pair.sessionId)
    expect(session).toEqual({
      id: pair.sessionId,
      userId: 'id-1',
      deviceName: 'MacBook da Ana',
      deviceKind: 'desktop',
      createdAt: now,
      lastUsedAt: now,
      absoluteExpiresAt: addDays(now, 90),
      revokedAt: null,
      revokedReason: null,
    })
    expect(pair).toEqual({
      accessToken: `access:id-1:${pair.sessionId}`,
      refreshToken: 'token-2',
      sessionId: pair.sessionId,
      expiresIn: 900,
    })
    const stored = await deps.refreshTokens.findByHash('digest:token-2')
    expect(stored).toMatchObject({
      sessionId: pair.sessionId,
      expiresAt: addDays(now, 30),
      usedAt: null,
    })
  })

  it('apara espaços do deviceName antes de gravar', async () => {
    const { deps, useCase } = await setup()

    const pair = expectTokenPair(
      await useCase.execute({
        email: 'ana@x.com',
        password: PASSWORD,
        deviceName: '  Mac da Ana  ',
      }),
    )

    expect((await deps.sessions.findById(pair.sessionId))?.deviceName).toBe(
      'Mac da Ana',
    )
  })

  it('login com senha errada e com e-mail inexistente dão o mesmo invalid_credentials', async () => {
    const { deps, useCase } = await setup()

    const wrongPassword = await useCase
      .execute({
        email: 'ana@x.com',
        password: 'outra-senha-longa',
        deviceName: 'Mac',
      })
      .catch((error: unknown) => error)
    const unknownEmail = await useCase
      .execute({ email: 'bia@x.com', password: PASSWORD, deviceName: 'Mac' })
      .catch((error: unknown) => error)

    expect(wrongPassword).toMatchObject({
      code: 'invalid_credentials',
      message: 'E-mail ou senha incorretos.',
    })
    expect(unknownEmail).toMatchObject({
      code: 'invalid_credentials',
      message: 'E-mail ou senha incorretos.',
    })
    expect(deps.sessions.items.size).toBe(0)
    expect(deps.refreshTokens.items.size).toBe(0)
  })

  it('login com e-mail inexistente ainda chama hasher.verify (tempo constante)', async () => {
    const { deps, useCase } = await setup()
    const verify = vi.spyOn(deps.passwords, 'verify')

    await expect(
      useCase.execute({
        email: 'bia@x.com',
        password: PASSWORD,
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' })

    expect(verify).toHaveBeenCalledTimes(1)
    expect(verify.mock.calls[0]?.[0]).toBe(PASSWORD)
    expect(verify.mock.calls[0]?.[1]).toMatch(/^\$2[aby]\$12\$/)
  })

  it('login funciona com e-mail não confirmado', async () => {
    const { deps, useCase } = await setup()
    expect((await deps.users.findById('id-1'))?.emailVerifiedAt).toBeNull()

    await expect(
      useCase.execute({
        email: 'ana@x.com',
        password: PASSWORD,
        deviceName: 'Mac',
      }),
    ).resolves.toMatchObject({ expiresIn: 900 })
  })

  it('audita auth.login com sucesso', async () => {
    const { deps, useCase } = await setup()

    const pair = expectTokenPair(
      await useCase.execute({
        email: 'ana@x.com',
        password: PASSWORD,
        deviceName: 'Mac',
        ip: '10.0.0.1',
      }),
    )

    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
        ip: '10.0.0.1',
      },
    ])
  })

  it('audita auth.login negado (senha errada e e-mail inexistente)', async () => {
    const { deps, useCase } = await setup()

    await useCase
      .execute({
        email: 'ana@x.com',
        password: 'outra-senha-longa',
        deviceName: 'Mac',
        ip: '10.0.0.1',
      })
      .catch(() => undefined)
    await useCase
      .execute({ email: 'bia@x.com', password: PASSWORD, deviceName: 'Mac' })
      .catch(() => undefined)

    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        outcome: 'denied',
        metadata: { reason: 'invalid_credentials' },
        ip: '10.0.0.1',
      },
      {
        actorType: 'person',
        actorId: undefined,
        action: 'auth.login',
        outcome: 'denied',
        metadata: { reason: 'invalid_credentials' },
        ip: undefined,
      },
    ])
  })

  it('login de quem tem duas etapas devolve mfaRequired, sem sessão, e audita o pedido', async () => {
    const { deps, useCase } = await setup()
    await deps.twoFactors.upsertPending('id-1', 'plain:SECRET')
    await deps.twoFactors.enable('id-1', deps.clock.now(), 1)

    const result = await useCase.execute({
      email: 'ana@x.com',
      password: PASSWORD,
      deviceName: 'Mac',
      ip: '10.0.0.1',
    })

    expect(result).toEqual({
      mfaRequired: true,
      challengeToken: expect.any(String) as string,
      expiresIn: 300,
    })
    expect(deps.sessions.items.size).toBe(0)
    expect(deps.mfaChallenges.items.size).toBe(1)
    expect([...deps.mfaChallenges.items.values()][0]).toMatchObject({
      userId: 'id-1',
      method: 'password',
    })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        outcome: 'asked',
        metadata: { reason: 'mfa_required' },
        ip: '10.0.0.1',
      },
    ])
  })
})
