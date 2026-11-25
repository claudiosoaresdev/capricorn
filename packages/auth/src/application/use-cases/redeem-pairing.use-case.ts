import type { Session, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import {
  addDays,
  isExpired,
  SESSION_ABSOLUTE_TTL_DAYS,
} from '../../domain/policies.ts'
import { issueTokenPair } from '../issue-token-pair.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

const INVALID_CODE_MESSAGE = 'Código de pareamento inválido ou expirado.'

export class RedeemPairing {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  /** O celular não pede duas etapas: o computador que mostrou o QR já passou por elas. */
  async execute(input: {
    code: string
    deviceName: string
  }): Promise<TokenPair> {
    const { pairingCodes, users, sessions, audit } = this.deps
    const now = this.deps.clock.now()
    const stored = await pairingCodes.findByHash(
      this.deps.digest.digest(input.code),
    )
    if (!stored || stored.usedAt || isExpired(stored.expiresAt, now)) {
      throw new AuthError('invalid_token', INVALID_CODE_MESSAGE)
    }
    // Remover o computador (ou trocar a senha) depois de gerar o QR invalida o código.
    const origin = await sessions.findById(stored.originSessionId)
    if (
      !origin ||
      origin.revokedAt !== null ||
      isExpired(origin.absoluteExpiresAt, now)
    ) {
      throw new AuthError('invalid_token', INVALID_CODE_MESSAGE)
    }
    const user = await users.findById(stored.userId)
    const sessionId = this.deps.ids.next()
    if (!user || !(await pairingCodes.markUsed(stored.id, now, sessionId))) {
      throw new AuthError('invalid_token', INVALID_CODE_MESSAGE)
    }

    const deviceName = input.deviceName.trim()
    const session: Session = {
      id: sessionId,
      userId: user.id,
      deviceName,
      deviceKind: 'mobile',
      createdAt: now,
      lastUsedAt: now,
      absoluteExpiresAt: addDays(now, SESSION_ABSOLUTE_TTL_DAYS),
      revokedAt: null,
      revokedReason: null,
    }
    await sessions.create(session)
    const pair = await issueTokenPair(this.deps, session, now)
    await this.deps.email.sendDevicePaired(user.email, {
      name: user.name,
      deviceName,
    })
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.device_paired',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'success',
    })
    return pair
  }
}
