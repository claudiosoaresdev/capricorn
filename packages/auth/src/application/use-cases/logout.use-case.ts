import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class Logout {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { sessionId: string }): Promise<void> {
    const session = await this.deps.sessions.findById(input.sessionId)
    if (!session || session.revokedAt !== null) return

    await this.deps.sessions.revoke(session.id, 'logout', this.deps.clock.now())
    await this.deps.audit.record({
      actorType: 'person',
      actorId: session.userId,
      action: 'auth.logout',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'success',
    })
  }
}
