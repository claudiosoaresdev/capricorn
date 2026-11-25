import { describe, expect, it } from 'vitest'

import { PAIRING_TTL_SECONDS } from '../../domain/policies.ts'
import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { StartPairing } from './start-pairing.use-case.ts'

describe('StartPairing', () => {
  it('guarda só o hash do código, uso único, válido por 120 s', async () => {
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

    const result = await new StartPairing(deps).execute({
      userId: 'id-1',
      sessionId: desktop.sessionId,
    })

    expect(result.expiresAt).toEqual(
      new Date(deps.clock.now().getTime() + PAIRING_TTL_SECONDS * 1000),
    )
    const stored = await deps.pairingCodes.findById(result.pairingId)
    expect(stored).toEqual({
      id: result.pairingId,
      userId: 'id-1',
      originSessionId: desktop.sessionId,
      codeHash: deps.digest.digest(result.code),
      expiresAt: result.expiresAt,
      usedAt: null,
      createdSessionId: null,
    })
    expect(JSON.stringify(stored)).not.toContain(`"${result.code}"`)
  })
})
