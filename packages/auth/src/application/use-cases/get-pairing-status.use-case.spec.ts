import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { GetPairingStatus } from './get-pairing-status.use-case.ts'
import { Login } from './login.use-case.ts'
import { RedeemPairing } from './redeem-pairing.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { StartPairing } from './start-pairing.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  for (const email of ['ana@x.com', 'bia@x.com']) {
    await new SignUp(deps).execute({
      name: 'P',
      email,
      password: 'senha-muito-longa',
    })
  }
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
  return { deps, started, useCase: new GetPairingStatus(deps) }
}

describe('GetPairingStatus', () => {
  it('pending → paired com deviceName', async () => {
    const { deps, started, useCase } = await setup()

    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'pending' })

    await new RedeemPairing(deps).execute({
      code: started.code,
      deviceName: 'iPhone',
    })

    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'paired', deviceName: 'iPhone' })
  })

  it('não usado e vencido (now >= expiresAt) → expired', async () => {
    const { deps, started, useCase } = await setup()

    deps.clock.advance(119_000)
    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'pending' })

    deps.clock.advance(1_000)
    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'expired' })
  })

  it('pareamento alheio ou inexistente → not_found', async () => {
    const { started, useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'id-2', pairingId: started.pairingId }),
    ).rejects.toMatchObject({ code: 'not_found' })
    await expect(
      useCase.execute({ userId: 'id-1', pairingId: 'nope' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('pareado cuja sessão sumiu → paired sem deviceName', async () => {
    const { deps, started, useCase } = await setup()
    const pair = await new RedeemPairing(deps).execute({
      code: started.code,
      deviceName: 'iPhone',
    })
    deps.sessions.items.delete(pair.sessionId)

    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'paired' })
  })

  it('usado sem sessão registrada → paired sem deviceName', async () => {
    const { deps, started, useCase } = await setup()
    const stored = deps.pairingCodes.items.get(started.pairingId)!
    deps.pairingCodes.items.set(started.pairingId, {
      ...stored,
      usedAt: deps.clock.now(),
    })

    expect(
      await useCase.execute({ userId: 'id-1', pairingId: started.pairingId }),
    ).toEqual({ status: 'paired' })
  })
})
