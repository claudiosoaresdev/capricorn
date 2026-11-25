import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class RevokeOtherSessions {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    userId: string
    currentSessionId: string
  }): Promise<{ revoked: number }> {
    const { sessions } = this.deps
    const now = this.deps.clock.now()
    const others = (await sessions.listActiveForUser(input.userId, now)).filter(
      (session) => session.id !== input.currentSessionId,
    )

    await sessions.revokeAllForUser(
      input.userId,
      'others_removed',
      now,
      input.currentSessionId,
    )
    await this.deps.audit.record({
      actorType: 'person',
      actorId: input.userId,
      action: 'auth.other_sessions_revoked',
      subjectType: 'session',
      subjectId: input.currentSessionId,
      outcome: 'success',
      metadata: { reason: 'others_removed', revoked: others.length },
    })
    return { revoked: others.length }
  }
}
