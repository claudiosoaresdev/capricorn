import { AuthError } from '../../domain/errors.ts'
import { isExpired } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class GetPairingStatus {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { userId: string; pairingId: string }): Promise<{
    status: 'pending' | 'paired' | 'expired'
    deviceName?: string
  }> {
    const stored = await this.deps.pairingCodes.findById(input.pairingId)
    if (stored?.userId !== input.userId) {
      throw new AuthError('not_found', 'Pareamento não encontrado.')
    }
    if (stored.usedAt) {
      const session = stored.createdSessionId
        ? await this.deps.sessions.findById(stored.createdSessionId)
        : null
      return session
        ? { status: 'paired', deviceName: session.deviceName }
        : { status: 'paired' }
    }
    return {
      status: isExpired(stored.expiresAt, this.deps.clock.now())
        ? 'expired'
        : 'pending',
    }
  }
}
