import {
  addMinutes,
  LOGIN_CODE_TTL_MINUTES,
  normalizeEmail,
} from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface RequestLoginCodeInput {
  email: string
  deviceName: string
  ip?: string
}

export class RequestLoginCode {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  /** Nunca revela se o e-mail tem conta: sem conta, resolve sem enviar nem gravar nada. */
  async execute(input: RequestLoginCodeInput): Promise<void> {
    const { users, loginCodes, oneTimeCodes, codeDigest, email, audit } =
      this.deps
    const user = await users.findByEmail(normalizeEmail(input.email))
    if (!user) return

    const now = this.deps.clock.now()
    await loginCodes.invalidateActive(user.id, now)
    const code = oneTimeCodes.generate()
    await loginCodes.create({
      id: this.deps.ids.next(),
      userId: user.id,
      codeHash: codeDigest.digest(code),
      expiresAt: addMinutes(now, LOGIN_CODE_TTL_MINUTES),
      attempts: 0,
      usedAt: null,
    })
    await email.sendLoginCode(user.email, {
      name: user.name,
      code,
      deviceName: input.deviceName.trim(),
    })
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.login_code_requested',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
      ip: input.ip,
    })
  }
}
