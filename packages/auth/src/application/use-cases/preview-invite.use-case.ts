import { AuthError } from '../../domain/errors.ts'
import { isExpired } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

const INVALID_INVITE_MESSAGE = 'Convite inválido ou expirado.'

export interface InvitePreview {
  companyName: string
  inviterName: string
  role: 'admin' | 'member'
  /** O e-mail do próprio convidado: quem tem o token recebeu o link nesse endereço. */
  email: string
}

/**
 * Mostra, antes do aceite, para qual empresa e por quem o convite foi feito. Só leitura: não
 * consome o convite. Qualquer convite que não dê para aceitar (desconhecido, expirado,
 * revogado, já aceito, empresa ou quem convidou sumiram) recebe a mesma resposta.
 */
export class PreviewInvite {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { token: string }): Promise<InvitePreview> {
    const invite = await this.deps.invites.findByHash(
      this.deps.digest.digest(input.token),
    )
    if (
      !invite ||
      invite.acceptedAt ||
      invite.revokedAt ||
      isExpired(invite.expiresAt, this.deps.clock.now())
    ) {
      throw new AuthError('invalid_token', INVALID_INVITE_MESSAGE)
    }
    const [company, inviter] = await Promise.all([
      this.deps.companies.findById(invite.companyId),
      this.deps.users.findById(invite.invitedById),
    ])
    if (!company || !inviter) {
      throw new AuthError('invalid_token', INVALID_INVITE_MESSAGE)
    }
    return {
      companyName: company.name,
      inviterName: inviter.name,
      role: invite.role,
      email: invite.email,
    }
  }
}
