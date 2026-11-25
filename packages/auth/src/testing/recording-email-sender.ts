import type { AuthEmailSender } from '../application/ports/auth-email-sender.port.ts'

export interface SentEmail {
  kind:
    | 'email_verification'
    | 'password_reset'
    | 'password_changed'
    | 'account_already_exists'
    | 'invite'
    | 'device_paired'
    | 'login_code'
    | 'two_factor_enabled'
    | 'two_factor_disabled'
    | 'recovery_code_used'
  to: string
  data: Record<string, unknown>
}

export class RecordingEmailSender implements AuthEmailSender {
  readonly sent: SentEmail[] = []

  private record(
    kind: SentEmail['kind'],
    to: string,
    data: object,
  ): Promise<void> {
    this.sent.push({ kind, to, data: { ...data } })
    return Promise.resolve()
  }

  sendEmailVerification(to: string, data: { name: string; token: string }) {
    return this.record('email_verification', to, data)
  }

  sendPasswordReset(to: string, data: { name: string; token: string }) {
    return this.record('password_reset', to, data)
  }

  sendPasswordChanged(to: string, data: { name: string }) {
    return this.record('password_changed', to, data)
  }

  sendAccountAlreadyExists(to: string, data: { name: string }) {
    return this.record('account_already_exists', to, data)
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
    return this.record('invite', to, data)
  }

  sendDevicePaired(to: string, data: { name: string; deviceName: string }) {
    return this.record('device_paired', to, data)
  }

  sendLoginCode(
    to: string,
    data: { name: string; code: string; deviceName: string },
  ) {
    return this.record('login_code', to, data)
  }

  sendTwoFactorEnabled(to: string, data: { name: string }) {
    return this.record('two_factor_enabled', to, data)
  }

  sendTwoFactorDisabled(to: string, data: { name: string }) {
    return this.record('two_factor_disabled', to, data)
  }

  sendRecoveryCodeUsed(to: string, data: { name: string; remaining: number }) {
    return this.record('recovery_code_used', to, data)
  }
}
