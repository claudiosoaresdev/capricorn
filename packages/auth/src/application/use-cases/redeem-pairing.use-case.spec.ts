import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { RedeemPairing } from './redeem-pairing.use-case.ts'
import { RevokeSession } from './revoke-session.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { StartPairing } from './start-pairing.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  const desktop = expectTokenPair(
    await new Login(deps).execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Mac',
    }),
  )
  const started = await new StartPairing(deps).execute({
    userId: 'id-1',
    sessionId: desktop.sessionId,
  })
  deps.audit.events.length = 0
  deps.email.sent.length = 0
  return {
    deps,
    started,
    desktop,
    useCase: new RedeemPairing(deps),
  }
}

describe('RedeemPairing', () => {
  it('cria sessão mobile da mesma pessoa, devolve tokens, manda e-mail e audita', async () => {
    const { deps, started, useCase } = await setup()

    const pair = await useCase.execute({
      code: started.code,
      deviceName: '  iPhone da Ana ',
    })

    const session = await deps.sessions.findById(pair.sessionId)
    expect(session).toMatchObject({
      userId: 'id-1',
      deviceName: 'iPhone da Ana',
      deviceKind: 'mobile',
      absoluteExpiresAt: new Date('2026-04-01T00:00:00.000Z'),
      revokedAt: null,
    })
    expect(pair.refreshToken).toBeTruthy()
    expect(deps.accessTokens.verify(pair.accessToken)).toMatchObject({
      userId: 'id-1',
      sessionId: pair.sessionId,
    })
    expect(await deps.pairingCodes.findById(started.pairingId)).toMatchObject({
      usedAt: deps.clock.now(),
      createdSessionId: pair.sessionId,
    })
    expect(deps.email.sent).toEqual([
      {
        kind: 'device_paired',
        to: 'ana@x.com',
        data: { name: 'Ana', deviceName: 'iPhone da Ana' },
      },
    ])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.device_paired',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
      },
    ])
  })

  it('código vale 120 s: com 119 s passa, com 120 s é invalid_token', async () => {
    const early = await setup()
    early.deps.clock.advance(119_000)
    await expect(
      early.useCase.execute({ code: early.started.code, deviceName: 'iPhone' }),
    ).resolves.toMatchObject({ sessionId: expect.any(String) as string })

    const late = await setup()
    late.deps.clock.advance(120_000)
    await expect(
      late.useCase.execute({ code: late.started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('código é uso único: segundo redeem → invalid_token', async () => {
    const { started, useCase } = await setup()
    await useCase.execute({ code: started.code, deviceName: 'iPhone' })

    await expect(
      useCase.execute({ code: started.code, deviceName: 'Outro' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('código desconhecido → invalid_token', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ code: 'nao-existe', deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('corrida: perde o markUsed atômico → invalid_token e nenhuma sessão criada', async () => {
    const { deps, started, useCase } = await setup()
    const sessionsBefore = deps.sessions.items.size
    deps.pairingCodes.markUsed = () => Promise.resolve(false)

    await expect(
      useCase.execute({ code: started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.sessions.items.size).toBe(sessionsBefore)
  })

  it('pessoa dona do código não existe mais → invalid_token', async () => {
    const { deps, started, useCase } = await setup()
    deps.users.items.delete('id-1')

    await expect(
      useCase.execute({ code: started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('não pede duas etapas mesmo com elas ligadas: devolve TokenPair direto', async () => {
    const { deps, started, useCase } = await setup()
    await deps.twoFactors.upsertPending('id-1', 'plain:SECRET')
    await deps.twoFactors.enable('id-1', deps.clock.now(), 1)

    const result = await useCase.execute({
      code: started.code,
      deviceName: 'iPhone',
    })

    expect(result).not.toHaveProperty('mfaRequired')
    expect(result).toMatchObject({
      sessionId: expect.any(String) as string,
      expiresIn: 900,
    })
    expect((await deps.sessions.findById(result.sessionId))?.deviceKind).toBe(
      'mobile',
    )
    expect(deps.mfaChallenges.items.size).toBe(0)
  })

  it('sessão de origem removida depois de gerar o código → invalid_token e nenhuma sessão criada', async () => {
    const { deps, started, desktop, useCase } = await setup()
    await new RevokeSession(deps).execute({
      userId: 'id-1',
      sessionId: desktop.sessionId,
    })
    const sessionsBefore = deps.sessions.items.size

    await expect(
      useCase.execute({ code: started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.sessions.items.size).toBe(sessionsBefore)
    expect((await deps.pairingCodes.findById(started.pairingId))?.usedAt).toBe(
      null,
    )
  })

  it('sessão de origem vencida (absoluteExpiresAt) → invalid_token', async () => {
    const { deps, started, desktop, useCase } = await setup()
    const origin = deps.sessions.items.get(desktop.sessionId)
    if (!origin) throw new Error('sessão de origem ausente')
    origin.absoluteExpiresAt = deps.clock.now()

    await expect(
      useCase.execute({ code: started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('sessão de origem não existe mais → invalid_token', async () => {
    const { deps, started, desktop, useCase } = await setup()
    deps.sessions.items.delete(desktop.sessionId)

    await expect(
      useCase.execute({ code: started.code, deviceName: 'iPhone' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })
})
