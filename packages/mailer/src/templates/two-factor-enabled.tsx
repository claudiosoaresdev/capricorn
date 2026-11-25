import type { TemplateData } from '../types.ts'
import { EmailLayout, Paragraph } from './layout.tsx'

export const subject = () => 'Verificação em duas etapas ativada'

export function TwoFactorEnabled({ name }: TemplateData['two-factor-enabled']) {
  return (
    <EmailLayout
      preview="A verificação em duas etapas foi ligada."
      title="Verificação em duas etapas ativada"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        A verificação em duas etapas foi ligada na sua conta. Agora, entrar num
        computador pede também o código do app autenticador.
      </Paragraph>
      <Paragraph>
        Guarde os 10 códigos de recuperação num lugar seguro. Se não foi você,
        redefina a senha agora.
      </Paragraph>
    </EmailLayout>
  )
}
