import { describe, expect, it } from 'vitest'

import type { MfaChallengeResult } from '../../domain/entities.ts'
import { createInMemoryAuthDeps } from '../../testing.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { Login } from './login.use-case.ts'
import { RequestLoginCode } from './request-login-code.use-case.ts'
import { SetupTwoFactor } from './setup-two-factor.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { VerifyLoginCode } from './verify-login-code.use-case.ts'
import { VerifyTwoFactor } from './verify-two-factor.use-case.ts'

const PASSWORD = 'senha-muito-longa'
const MINUTE = 60_000

async function enableTwoFactor(deps: AuthDeps): Promise<string[]> {
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: PASSWORD,
  })
  await new SetupTwoFactor(deps).execute({
    userId: 'id-1',
    currentPassword: PASSWORD,
  })
  const { recoveryCodes } = await new EnableTwoFactor(deps).execute({
    userId: 'id-1',
    code: '123456',
  })
  return recoveryCodes
}

async function login(deps: AuthDeps): Promise<string> {
  const result = (await new Login(deps).execute({
    email: 'ana@x.com',
    password: PASSWORD,
    deviceName: 'Mac',
  })) as MfaChallengeResult
  return result.challengeToken
}

async function setup() {
  const deps = createInMemoryAuthDeps()
  const recoveryCodes = await enableTwoFactor(deps)
  const challengeToken = await login(deps)
  deps.email.sent.length = 0
  deps.audit.events.length = 0
  return {
    deps,
    recoveryCodes,
    challengeToken,
    useCase: new VerifyTwoFactor(deps),
  }
}

const failedEvent = (factor: string, reason: string, ip?: string) => ({
  actorType: 'person',
  actorId: 'id-1',
  action: 'auth.2fa_failed',
  outcome: 'denied',
  metadata: { step: 'verify', factor, reason },
  ip,
})

describe('VerifyTwoFactor', () => {
  it('verify com código do app cria sessão desktop e marca o desafio usado', async () => {
    const { deps, challengeToken, useCase } = await setup()
    const now = deps.clock.now()

    const pair = await useCase.execute({
      challengeToken,
      code: ' 654321 ',
      deviceName: ' Mac da Ana ',
      ip: '1.2.3.4',
    })

    expect(pair).toMatchObject({ expiresIn: 900 })
    expect(await deps.sessions.findById(pair.sessionId)).toMatchObject({
      userId: 'id-1',
      deviceName: 'Mac da Ana',
      deviceKind: 'desktop',
      revokedAt: null,
    })
    expect(deps.accessTokens.verify(pair.accessToken)).toMatchObject({
      userId: 'id-1',
      sessionId: pair.sessionId,
    })
    const challenge = [...deps.mfaChallenges.items.values()][0]
    expect(challenge?.usedAt).toEqual(now)
    expect((await deps.twoFactors.findByUser('id-1'))?.lastUsedStep).toBe(2)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
        metadata: { method: 'mfa', firstFactor: 'password', factor: 'totp' },
        ip: '1.2.3.4',
      },
    ])
  })

  it('o desafio vem também do login por código por e-mail', async () => {
    const deps = createInMemoryAuthDeps()
    await enableTwoFactor(deps)
    await new RequestLoginCode(deps).execute({
      email: 'ana@x.com',
      deviceName: 'Mac',
    })
    const result = (await new VerifyLoginCode(deps).execute({
      email: 'ana@x.com',
      code: '000001',
      deviceName: 'Mac',
    })) as MfaChallengeResult
    deps.audit.events.length = 0

    const pair = await new VerifyTwoFactor(deps).execute({
      challengeToken: result.challengeToken,
      code: '654321',
      deviceName: 'Mac',
    })

    expect(deps.audit.events[0]).toMatchObject({
      subjectId: pair.sessionId,
      metadata: { method: 'mfa', firstFactor: 'email_code', factor: 'totp' },
    })
  })

  it('verify com o mesmo código duas vezes → segunda é invalid_code (lastUsedStep)', async () => {
    const { deps, challengeToken, useCase } = await setup()
    await useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' })
    const second = await login(deps)
    deps.audit.events.length = 0

    await expect(
      useCase.execute({
        challengeToken: second,
        code: '654321',
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })

    expect(deps.sessions.items.size).toBe(1)
    expect(deps.audit.events).toEqual([failedEvent('totp', 'invalid_code')])
  })

  it('código do app já usado no enable não serve no verify', async () => {
    const { deps, challengeToken, useCase } = await setup()

    await expect(
      useCase.execute({ challengeToken, code: '123456', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
    expect(deps.sessions.items.size).toBe(0)
  })

  it('código errado → invalid_code, audita 2fa_failed e o desafio continua valendo', async () => {
    const { deps, challengeToken, useCase } = await setup()

    await expect(
      useCase.execute({ challengeToken, code: '000000', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
    expect(deps.audit.events).toEqual([failedEvent('totp', 'invalid_code')])

    const pair = await useCase.execute({
      challengeToken,
      code: '654321',
      deviceName: 'Mac',
    })
    expect(pair.sessionId).toBeDefined()
  })

  it('verify com código de recuperação gasta o código e envia recovery-code-used com remaining 9', async () => {
    const { deps, recoveryCodes, challengeToken, useCase } = await setup()
    const code = recoveryCodes[3] as string
    const now = deps.clock.now()

    const pair = await useCase.execute({
      challengeToken,
      recoveryCode: ` ${code.toUpperCase()} `,
      deviceName: 'Mac',
    })

    expect(await deps.sessions.findById(pair.sessionId)).toMatchObject({
      userId: 'id-1',
      deviceKind: 'desktop',
    })
    const spent = [...deps.recoveryCodes.items.values()].find(
      (c) => c.codeHash === `digest:${code}`,
    )
    expect(spent?.usedAt).toEqual(now)
    expect(await deps.recoveryCodes.countUnused('id-1')).toBe(9)
    expect(deps.email.sent).toEqual([
      {
        kind: 'recovery_code_used',
        to: 'ana@x.com',
        data: { name: 'Ana', remaining: 9 },
      },
    ])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.recovery_code_used',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
        metadata: { remaining: 9 },
        ip: undefined,
      },
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
        metadata: {
          method: 'mfa',
          firstFactor: 'password',
          factor: 'recovery_code',
        },
        ip: undefined,
      },
    ])
  })

  it('código de recuperação já usado → invalid_code', async () => {
    const { deps, recoveryCodes, challengeToken, useCase } = await setup()
    const code = recoveryCodes[0] as string
    await useCase.execute({
      challengeToken,
      recoveryCode: code,
      deviceName: 'Mac',
    })
    const second = await login(deps)
    deps.audit.events.length = 0
    deps.email.sent.length = 0

    await expect(
      useCase.execute({
        challengeToken: second,
        recoveryCode: code,
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })

    expect(deps.email.sent).toEqual([])
    expect(deps.audit.events).toEqual([
      failedEvent('recovery_code', 'invalid_code'),
    ])
  })

  it('código de recuperação inexistente → invalid_code', async () => {
    const { challengeToken, useCase } = await setup()

    await expect(
      useCase.execute({
        challengeToken,
        recoveryCode: 'zzzz-zzzz',
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
  })

  it('desafio expira em 5 min → invalid_token', async () => {
    const early = await setup()
    early.deps.clock.advance(5 * MINUTE - 1000)
    expect(
      (
        await early.useCase.execute({
          challengeToken: early.challengeToken,
          code: '654321',
          deviceName: 'Mac',
        })
      ).sessionId,
    ).toBeDefined()

    const late = await setup()
    late.deps.clock.advance(5 * MINUTE)
    await expect(
      late.useCase.execute({
        challengeToken: late.challengeToken,
        code: '654321',
        deviceName: 'Mac',
        ip: '1.2.3.4',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(late.deps.sessions.items.size).toBe(0)
    expect(late.deps.audit.events).toEqual([
      failedEvent('totp', 'invalid_token', '1.2.3.4'),
    ])
  })

  it('5 erros derrubam o desafio → 6ª tentativa, mesmo certa, é invalid_token', async () => {
    const { deps, challengeToken, useCase } = await setup()
    for (let i = 0; i < 5; i += 1) {
      await expect(
        useCase.execute({ challengeToken, code: '000000', deviceName: 'Mac' }),
      ).rejects.toMatchObject({ code: 'invalid_code' })
    }

    await expect(
      useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.sessions.items.size).toBe(0)
    // o código certo não foi consumido pela tentativa recusada
    expect((await deps.twoFactors.findByUser('id-1'))?.lastUsedStep).toBe(1)
  })

  it('4 erros e o certo na quinta tentativa ainda entra', async () => {
    const { challengeToken, useCase } = await setup()
    for (let i = 0; i < 4; i += 1) {
      await expect(
        useCase.execute({ challengeToken, code: '000000', deviceName: 'Mac' }),
      ).rejects.toMatchObject({ code: 'invalid_code' })
    }

    const pair = await useCase.execute({
      challengeToken,
      code: '654321',
      deviceName: 'Mac',
    })
    expect(pair.sessionId).toBeDefined()
  })

  it('desafio já usado → invalid_token', async () => {
    const { deps, challengeToken, useCase } = await setup()
    await useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' })
    deps.audit.events.length = 0

    await expect(
      useCase.execute({
        challengeToken,
        recoveryCode: 'rc01-aaaa',
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(await deps.recoveryCodes.countUnused('id-1')).toBe(10)
    expect(deps.audit.events).toEqual([
      failedEvent('recovery_code', 'invalid_token'),
    ])
  })

  it('token de desafio desconhecido → invalid_token, sem ator no histórico', async () => {
    const { deps, useCase } = await setup()

    await expect(
      useCase.execute({
        challengeToken: 'nope',
        code: '654321',
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: undefined,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'verify', factor: 'totp', reason: 'invalid_token' },
        ip: undefined,
      },
    ])
  })

  it('duas etapas desligadas depois do desafio → invalid_token', async () => {
    const { deps, challengeToken, useCase } = await setup()
    await deps.twoFactors.remove('id-1')

    await expect(
      useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('pessoa removida depois do desafio → invalid_token', async () => {
    const { deps, challengeToken, useCase } = await setup()
    deps.users.items.delete('id-1')

    await expect(
      useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('markUsed do desafio devolvendo false (corrida) → invalid_token, sem sessão', async () => {
    const { deps, challengeToken, useCase } = await setup()
    deps.mfaChallenges.markUsed = () => Promise.resolve(false)

    await expect(
      useCase.execute({ challengeToken, code: '654321', deviceName: 'Mac' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect(deps.sessions.items.size).toBe(0)
  })

  it('markUsed do código de recuperação devolvendo false (corrida) → invalid_code', async () => {
    const { deps, recoveryCodes, challengeToken, useCase } = await setup()
    deps.recoveryCodes.markUsed = () => Promise.resolve(false)

    await expect(
      useCase.execute({
        challengeToken,
        recoveryCode: recoveryCodes[0] as string,
        deviceName: 'Mac',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
    expect(deps.sessions.items.size).toBe(0)
  })
})
