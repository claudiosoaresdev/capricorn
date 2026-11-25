import type { TemplateData } from '../types.ts'
import {
  ActionButton,
  EmailLayout,
  Muted,
  Paragraph,
  VisibleLink,
} from './layout.tsx'

export const subject = () => 'Redefina sua senha'

export function PasswordReset({ name, url }: TemplateData['password-reset']) {
  return (
    <EmailLayout
      preview="Crie uma senha nova para a sua conta."
      title="Redefina sua senha"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        Use o botão abaixo para criar uma senha nova para a sua conta.
      </Paragraph>
      <ActionButton href={url}>Criar senha nova</ActionButton>
      <VisibleLink href={url} />
      <Muted>
        O link vale por 1 hora e um uso. Se não foi você, ignore este e-mail: a
        sua senha continua a mesma.
      </Muted>
    </EmailLayout>
  )
}
