import type { AuthEmailSender } from '@capricorn/auth'
import type { Mailer, TemplateData, TemplateName } from '@capricorn/mailer'

/** Avisado a cada envio; não leva o destinatário, para não ir parar no log. */
export interface SentEmailEvent {
  readonly template: TemplateName
  readonly id: string
  readonly previewUrl?: string
}

export interface MailerAuthEmailSenderOptions {
  /** Relógio da hora mostrada no e-mail de código ("Pedido às 14:32"). */
  readonly now?: () => Date
  readonly onSent?: (event: SentEmailEvent) => void
}

/** Os e-mails mostram a hora de Brasília: o produto é brasileiro e o servidor roda em UTC. */
const REQUESTED_AT = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

/** Páginas do web que recebem os links dos e-mails (caminhos em inglês, iguais em todo idioma). */
const LINK_PATHS = {
  verify: '/confirm-email',
  reset: '/reset-password',
  invite: '/invites',
} as const

/**
 * Porta `AuthEmailSender` sobre o `@capricorn/mailer`. Os links apontam direto para as páginas do
 * web em `APP_URL`: `/confirm-email`, `/reset-password` e `/invites` (com `?token=`), `/sign-in`
 * e `/forgot-password` (ver spec §7.3.1). A página escolhe o idioma (next-intl) e chama a API.
 */
export class MailerAuthEmailSender implements AuthEmailSender {
  private readonly mailer: Mailer
  private readonly appUrl: string
  private readonly now: () => Date
  private readonly onSent: (event: SentEmailEvent) => void

  constructor(
    mailer: Mailer,
    appUrl: string,
    options: MailerAuthEmailSenderOptions = {},
  ) {
    this.mailer = mailer
    this.appUrl = appUrl.replace(/\/+$/, '')
    this.now = options.now ?? (() => new Date())
    this.onSent = options.onSent ?? (() => {})
  }

  sendEmailVerification(to: string, data: { name: string; token: string }) {
    return this.send(to, 'email-verification', {
      name: data.name,
      url: this.link('verify', data.token),
    })
  }

  sendPasswordReset(to: string, data: { name: string; token: string }) {
    return this.send(to, 'password-reset', {
      name: data.name,
      url: this.link('reset', data.token),
    })
  }

  sendPasswordChanged(to: string, data: { name: string }) {
    return this.send(to, 'password-changed', { name: data.name })
  }

  sendAccountAlreadyExists(to: string, data: { name: string }) {
    return this.send(to, 'account-already-exists', {
      name: data.name,
      loginUrl: `${this.appUrl}/sign-in`,
      resetUrl: `${this.appUrl}/forgot-password`,
    })
  }

  sendInvite(
    to: string,
    data: {
      inviterName: string
      companyName: string
      role: 'admin' | 'member'
      token: string
    },
  ) {
    return this.send(to, 'invite', {
      inviterName: data.inviterName,
      companyName: data.companyName,
      role: data.role,
      url: this.link('invite', data.token),
    })
  }

  sendDevicePaired(to: string, data: { name: string; deviceName: string }) {
    return this.send(to, 'device-paired', {
      name: data.name,
      deviceName: data.deviceName,
    })
  }

  sendLoginCode(
    to: string,
    data: { name: string; code: string; deviceName: string },
  ) {
    return this.send(to, 'login-code', {
      name: data.name,
      code: data.code,
      deviceName: data.deviceName,
      requestedAt: REQUESTED_AT.format(this.now()),
    })
  }

  sendTwoFactorEnabled(to: string, data: { name: string }) {
    return this.send(to, 'two-factor-enabled', { name: data.name })
  }

  sendTwoFactorDisabled(to: string, data: { name: string }) {
    return this.send(to, 'two-factor-disabled', { name: data.name })
  }

  sendRecoveryCodeUsed(to: string, data: { name: string; remaining: number }) {
    return this.send(to, 'recovery-code-used', {
      name: data.name,
      remaining: data.remaining,
    })
  }

  private link(action: keyof typeof LINK_PATHS, token: string): string {
    return `${this.appUrl}${LINK_PATHS[action]}?token=${encodeURIComponent(token)}`
  }

  private async send<T extends TemplateName>(
    to: string,
    template: T,
    data: TemplateData[T],
  ): Promise<void> {
    const result = await this.mailer.send({ to, template, data })
    this.onSent({ template, ...result })
  }
}
