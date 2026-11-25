import { render } from '@react-email/components'
import { createElement } from 'react'

import type { RenderedEmail, TemplateData, TemplateName } from '../types.ts'
import {
  AccountAlreadyExists,
  subject as accountAlreadyExists,
} from './account-already-exists.tsx'
import { DevicePaired, subject as devicePaired } from './device-paired.tsx'
import {
  EmailVerification,
  subject as emailVerification,
} from './email-verification.tsx'
import { Invite, subject as invite } from './invite.tsx'
import { LoginCode, subject as loginCode } from './login-code.tsx'
import {
  PasswordChanged,
  subject as passwordChanged,
} from './password-changed.tsx'
import { PasswordReset, subject as passwordReset } from './password-reset.tsx'
import {
  RecoveryCodeUsed,
  subject as recoveryCodeUsed,
} from './recovery-code-used.tsx'
import {
  subject as twoFactorDisabled,
  TwoFactorDisabled,
} from './two-factor-disabled.tsx'
import {
  subject as twoFactorEnabled,
  TwoFactorEnabled,
} from './two-factor-enabled.tsx'

interface Definition<T extends TemplateName> {
  subject: (data: TemplateData[T]) => string
  component: (data: TemplateData[T]) => ReturnType<typeof createElement>
}

const TEMPLATES: { [T in TemplateName]: Definition<T> } = {
  'email-verification': {
    subject: emailVerification,
    component: EmailVerification,
  },
  'password-reset': { subject: passwordReset, component: PasswordReset },
  'password-changed': { subject: passwordChanged, component: PasswordChanged },
  'account-already-exists': {
    subject: accountAlreadyExists,
    component: AccountAlreadyExists,
  },
  invite: { subject: invite, component: Invite },
  'device-paired': { subject: devicePaired, component: DevicePaired },
  'login-code': { subject: loginCode, component: LoginCode },
  'two-factor-enabled': {
    subject: twoFactorEnabled,
    component: TwoFactorEnabled,
  },
  'two-factor-disabled': {
    subject: twoFactorDisabled,
    component: TwoFactorDisabled,
  },
  'recovery-code-used': {
    subject: recoveryCodeUsed,
    component: RecoveryCodeUsed,
  },
}

export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as TemplateName[]

export async function renderTemplate<T extends TemplateName>(
  name: T,
  data: TemplateData[T],
): Promise<RenderedEmail> {
  const definition: Definition<T> = TEMPLATES[name]
  const element = createElement(definition.component, data)
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ])
  return { subject: definition.subject(data), html, text }
}
