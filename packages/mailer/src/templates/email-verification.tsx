import type { TemplateData } from '../types.ts'
import {
  ActionButton,
  EmailLayout,
  Muted,
  Paragraph,
  VisibleLink,
} from './layout.tsx'

export const subject = () => 'Confirme seu e-mail'

export function EmailVerification({
  name,
  url,
}: TemplateData['email-verification']) {
  return (
    <EmailLayout
      preview="Confirme que este endereço é seu."
      title="Confirme seu e-mail"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        Confirme que este endereço é seu para poder convidar pessoas para a sua
        empresa.
      </Paragraph>
      <ActionButton href={url}>Confirmar e-mail</ActionButton>
      <VisibleLink href={url} />
      <Muted>
        O link vale por 24 horas. Se não foi você, ignore este e-mail.
      </Muted>
    </EmailLayout>
  )
}
