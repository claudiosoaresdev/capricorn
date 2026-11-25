import { addSeconds, PAIRING_TTL_SECONDS } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class StartPairing {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    userId: string
    sessionId: string
  }): Promise<{ pairingId: string; code: string; expiresAt: Date }> {
    const { pairingCodes, secureTokens, digest, ids, clock } = this.deps
    const code = secureTokens.generate()
    const pairingId = ids.next()
    const expiresAt = addSeconds(clock.now(), PAIRING_TTL_SECONDS)
    await pairingCodes.create({
      id: pairingId,
      userId: input.userId,
      originSessionId: input.sessionId,
      codeHash: digest.digest(code),
      expiresAt,
      usedAt: null,
      createdSessionId: null,
    })
    return { pairingId, code, expiresAt }
  }
}
