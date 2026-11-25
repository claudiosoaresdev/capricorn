import type { Invite, Session, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import {
  addDays,
  isExpired,
  SESSION_ABSOLUTE_TTL_DAYS,
  validatePassword,
} from '../../domain/policies.ts'
import { issueTokenPair } from '../issue-token-pair.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

const INVALID_INVITE_MESSAGE = 'Convite inválido ou expirado.'
const ACCOUNT_EXISTS_MESSAGE =
  'Já existe uma conta com este e-mail. Entre para aceitar o convite.'

export type AcceptInviteInput =
  | {
      token: string
      newUser: { name: string; password: string }
      deviceName: string
    }
  | { token: string; userId: string }

export interface AcceptInviteResult {
  membershipId: string
  /** Só quando a conta foi criada agora: a pessoa já entra no app desktop. */
  tokens?: TokenPair
}

export class AcceptInvite {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: AcceptInviteInput): Promise<AcceptInviteResult> {
    const now = this.deps.clock.now()
    const invite = await this.deps.invites.findByHash(
      this.deps.digest.digest(input.token),
    )
    if (
      !invite ||
      invite.acceptedAt ||
      invite.revokedAt ||
      isExpired(invite.expiresAt, now)
    ) {
      throw new AuthError('invalid_token', INVALID_INVITE_MESSAGE)
    }
    return 'userId' in input
      ? this.acceptWithAccount(invite, input.userId, now)
      : this.acceptWithNewAccount(invite, input, now)
  }

  private async acceptWithAccount(
    invite: Invite,
    userId: string,
    now: Date,
  ): Promise<AcceptInviteResult> {
    const user = await this.deps.users.findById(userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (user.email !== invite.email) {
      throw new AuthError(
        'invite_email_mismatch',
        'Este convite foi enviado para outro e-mail.',
      )
    }
    if (
      await this.deps.memberships.findByUserAndCompany(
        user.id,
        invite.companyId,
      )
    ) {
      throw new AuthError('already_member', 'Você já faz parte desta empresa.')
    }
    await this.claim(invite, now)
    const membershipId = await this.join(invite, user.id)
    return { membershipId }
  }

  private async acceptWithNewAccount(
    invite: Invite,
    input: {
      newUser: { name: string; password: string }
      deviceName: string
    },
    now: Date,
  ): Promise<AcceptInviteResult> {
    const { users, sessions } = this.deps
    validatePassword(input.newUser.password)
    if (await users.findByEmail(invite.email)) {
      throw new AuthError('forbidden', ACCOUNT_EXISTS_MESSAGE)
    }
    const passwordHash = await this.deps.passwords.hash(input.newUser.password)
    // Reserva o convite antes de criar qualquer coisa: o segundo envio do mesmo formulário
    // perde aqui e não cria conta nem vínculo.
    await this.claim(invite, now)
    const user = {
      id: this.deps.ids.next(),
      email: invite.email,
      name: input.newUser.name,
      passwordHash,
      // O convite chegou por esse e-mail: o endereço está provado.
      emailVerifiedAt: now,
      passwordChangedAt: null,
      createdAt: now,
    }
    try {
      await users.create(user)
    } catch (error) {
      // Cadastro concorrente com o mesmo e-mail (chave única).
      if (await users.findByEmail(invite.email)) {
        throw new AuthError('forbidden', ACCOUNT_EXISTS_MESSAGE)
      }
      throw error
    }
    await this.deps.audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.signup',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
    const membershipId = await this.join(invite, user.id)

    const session: Session = {
      id: this.deps.ids.next(),
      userId: user.id,
      deviceName: input.deviceName.trim(),
      deviceKind: 'desktop',
      createdAt: now,
      lastUsedAt: now,
      absoluteExpiresAt: addDays(now, SESSION_ABSOLUTE_TTL_DAYS),
      revokedAt: null,
      revokedReason: null,
    }
    await sessions.create(session)
    const tokens = await issueTokenPair(this.deps, session, now)
    return { membershipId, tokens }
  }

  /** Aceite atômico: só um pedido marca o convite; o outro recebe `invalid_token`. */
  private async claim(invite: Invite, now: Date): Promise<void> {
    if (!(await this.deps.invites.markAccepted(invite.id, now))) {
      throw new AuthError('invalid_token', INVALID_INVITE_MESSAGE)
    }
  }

  /** Cria o vínculo (o convite já está marcado como aceito) e audita. */
  private async join(invite: Invite, userId: string): Promise<string> {
    const { memberships } = this.deps
    const membershipId = this.deps.ids.next()
    try {
      await memberships.create({
        id: membershipId,
        userId,
        companyId: invite.companyId,
        role: invite.role,
        projectIds: invite.projectIds,
      })
    } catch (error) {
      // Outro pedido criou o vínculo antes (chave única pessoa + empresa).
      if (await memberships.findByUserAndCompany(userId, invite.companyId)) {
        throw new AuthError(
          'already_member',
          'Você já faz parte desta empresa.',
        )
      }
      throw error
    }
    await this.deps.audit.record({
      companyId: invite.companyId,
      actorType: 'person',
      actorId: userId,
      action: 'invite.accepted',
      subjectType: 'invite',
      subjectId: invite.id,
      outcome: 'success',
      metadata: { membershipId },
    })
    return membershipId
  }
}
