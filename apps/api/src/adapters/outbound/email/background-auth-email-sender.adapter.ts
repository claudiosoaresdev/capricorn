import type { AuthEmailSender } from '@capricorn/auth'

type Method = keyof AuthEmailSender

export interface BackgroundAuthEmailSenderOptions {
  /** Envio em segundo plano que falhou. Não recebe o destinatário, para não ir parar no log. */
  readonly onError: (method: Method, error: unknown) => void
}

/**
 * Decorador da porta `AuthEmailSender`: os e-mails dos fluxos públicos que não podem revelar
 * se a conta existe (cadastro, esqueci a senha, código por e-mail) saem sem a resposta esperar
 * o provedor. Assim o tempo de resposta é o mesmo com ou sem conta, e uma falha do provedor
 * vira log em vez de 500 só para quem tem conta. Os demais e-mails continuam esperando o envio.
 */
export class BackgroundAuthEmailSender implements AuthEmailSender {
  private readonly inner: AuthEmailSender
  private readonly onError: BackgroundAuthEmailSenderOptions['onError']

  constructor(
    inner: AuthEmailSender,
    options: BackgroundAuthEmailSenderOptions,
  ) {
    this.inner = inner
    this.onError = options.onError
  }

  sendEmailVerification(
    ...args: Parameters<AuthEmailSender['sendEmailVerification']>
  ) {
    return this.defer(
      'sendEmailVerification',
      this.inner.sendEmailVerification(...args),
    )
  }

  sendAccountAlreadyExists(
    ...args: Parameters<AuthEmailSender['sendAccountAlreadyExists']>
  ) {
    return this.defer(
      'sendAccountAlreadyExists',
      this.inner.sendAccountAlreadyExists(...args),
    )
  }

  sendPasswordReset(...args: Parameters<AuthEmailSender['sendPasswordReset']>) {
    return this.defer(
      'sendPasswordReset',
      this.inner.sendPasswordReset(...args),
    )
  }

  sendLoginCode(...args: Parameters<AuthEmailSender['sendLoginCode']>) {
    return this.defer('sendLoginCode', this.inner.sendLoginCode(...args))
  }

  sendPasswordChanged(
    ...args: Parameters<AuthEmailSender['sendPasswordChanged']>
  ) {
    return this.inner.sendPasswordChanged(...args)
  }

  sendInvite(...args: Parameters<AuthEmailSender['sendInvite']>) {
    return this.inner.sendInvite(...args)
  }

  sendDevicePaired(...args: Parameters<AuthEmailSender['sendDevicePaired']>) {
    return this.inner.sendDevicePaired(...args)
  }

  sendTwoFactorEnabled(
    ...args: Parameters<AuthEmailSender['sendTwoFactorEnabled']>
  ) {
    return this.inner.sendTwoFactorEnabled(...args)
  }

  sendTwoFactorDisabled(
    ...args: Parameters<AuthEmailSender['sendTwoFactorDisabled']>
  ) {
    return this.inner.sendTwoFactorDisabled(...args)
  }

  sendRecoveryCodeUsed(
    ...args: Parameters<AuthEmailSender['sendRecoveryCodeUsed']>
  ) {
    return this.inner.sendRecoveryCodeUsed(...args)
  }

  private defer(method: Method, sending: Promise<void>): Promise<void> {
    sending.catch((error: unknown) => this.onError(method, error))
    return Promise.resolve()
  }
}
