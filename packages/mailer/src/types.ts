export type TemplateName =
  | 'email-verification'
  | 'password-reset'
  | 'password-changed'
  | 'account-already-exists'
  | 'invite'
  | 'device-paired'
  | 'login-code'
  | 'two-factor-enabled'
  | 'two-factor-disabled'
  | 'recovery-code-used'

export type TemplateData = {
  'email-verification': { name: string; url: string }
  'password-reset': { name: string; url: string }
  'password-changed': { name: string }
  'account-already-exists': {
    name: string
    loginUrl: string
    resetUrl: string
  }
  invite: {
    inviterName: string
    companyName: string
    role: 'admin' | 'member'
    url: string
  }
  'device-paired': { name: string; deviceName: string }
  'login-code': {
    name: string
    code: string
    requestedAt: string
    deviceName: string
  }
  'two-factor-enabled': { name: string }
  'two-factor-disabled': { name: string }
  'recovery-code-used': { name: string; remaining: number }
}

export interface MailMessage<T extends TemplateName = TemplateName> {
  to: string
  template: T
  data: TemplateData[T]
}

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

export interface MailTransport {
  deliver(
    input: { from: string; to: string } & RenderedEmail,
  ): Promise<{ id: string; previewUrl?: string }>
}

export interface Mailer {
  send<T extends TemplateName>(
    message: MailMessage<T>,
  ): Promise<{ id: string; previewUrl?: string }>
}
