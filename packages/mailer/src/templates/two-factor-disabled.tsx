import type { TemplateData } from '../types.ts'
import { EmailLayout, Paragraph } from './layout.tsx'

export const subject = () => 'Verificação em duas etapas desativada'

export function TwoFactorDisabled({
  name,
}: TemplateData['two-factor-disabled']) {
  return (
    <EmailLayout
      preview="A verificação em duas etapas foi desligada."
      title="Verificação em duas etapas desativada"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        A verificação em duas etapas foi desligada na sua conta. Agora, só a
        senha ou o código por e-mail bastam para entrar. Os códigos de
        recuperação deixaram de valer.
      </Paragraph>
      <Paragraph>Se não foi você, redefina a senha agora.</Paragraph>
    </EmailLayout>
  )
}
