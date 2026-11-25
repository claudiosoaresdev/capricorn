import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class RenameSession {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  /** O tamanho (1–`DEVICE_NAME_MAX_CHARS`) é validado na rota. */
  async execute(input: {
    userId: string
    sessionId: string
    deviceName: string
  }): Promise<void> {
    const session = await this.deps.sessions.findById(input.sessionId)
    if (!session || session.userId !== input.userId) {
      throw new AuthError('not_found', 'Aparelho não encontrado.')
    }

    await this.deps.sessions.rename(session.id, input.deviceName.trim())
    await this.deps.audit.record({
      actorType: 'person',
      actorId: input.userId,
      action: 'auth.session_renamed',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'success',
    })
  }
}
