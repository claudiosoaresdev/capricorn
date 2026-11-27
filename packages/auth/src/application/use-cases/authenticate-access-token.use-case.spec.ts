import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { AuthenticateAccessToken } from './authenticate-access-token.use-case.ts'
import { Login } from './login.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  const pair = expectTokenPair(
    await new Login(deps).execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Mac',
    }),
  )
  return { deps, pair, useCase: new AuthenticateAccessToken(deps) }
}

describe('AuthenticateAccessToken', () => {
  it('devolve userId e sessionId de sessão ativa', async () => {
    const { pair, useCase } = await setup()

    await expect(
      useCase.execute({ accessToken: pair.accessToken }),
    ).resolves.toEqual({
      userId: 'id-1',
      sessionId: pair.sessionId,
    })
  })

  it('repassa quando o access token vence', async () => {
    const { deps, pair, useCase } = await setup()
    const expiresAt = new Date('2026-11-27T12:15:00Z')
    const verify = deps.accessTokens.verify.bind(deps.accessTokens)
    deps.accessTokens.verify = (token) => ({ ...verify(token), expiresAt })

    await expect(
      useCase.execute({ accessToken: pair.accessToken }),
    ).resolves.toEqual({
      userId: 'id-1',
      sessionId: pair.sessionId,
      expiresAt,
    })
  })

  it('JWT inválido → invalid_token', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ accessToken: 'lixo' }),
    ).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('AuthenticateAccessToken recusa sessão revogada mesmo com JWT válido', async () => {
    const { deps, pair, useCase } = await setup()
    await deps.sessions.revoke(pair.sessionId, 'logout', deps.clock.now())

    await expect(
      useCase.execute({ accessToken: pair.accessToken }),
    ).rejects.toMatchObject({
      code: 'session_revoked',
    })
  })

  it('sessão inexistente ou de outro usuário → invalid_token', async () => {
    const { pair, useCase } = await setup()

    await expect(
      useCase.execute({ accessToken: 'access:id-1:nada' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    await expect(
      useCase.execute({ accessToken: `access:id-9:${pair.sessionId}` }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('sessão além do teto absoluto → session_expired', async () => {
    const { deps, pair, useCase } = await setup()
    deps.clock.advance(90 * 86_400_000)

    await expect(
      useCase.execute({ accessToken: pair.accessToken }),
    ).rejects.toMatchObject({
      code: 'session_expired',
    })
  })
})
