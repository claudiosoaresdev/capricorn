import type { TemplateData } from '../types.ts'
import { EmailLayout, Paragraph } from './layout.tsx'

export const subject = () => 'Código de recuperação usado'

export function RecoveryCodeUsed({
  name,
  remaining,
}: TemplateData['recovery-code-used']) {
  return (
    <EmailLayout
      preview={`Restam ${remaining} códigos de recuperação.`}
      title="Código de recuperação usado"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        Um código de recuperação foi usado para entrar na sua conta. Cada código
        vale uma vez.
      </Paragraph>
      <Paragraph>Códigos restantes: {remaining} de 10.</Paragraph>
      <Paragraph>
        Se estiverem acabando, gere novos em Configurações › Duas etapas. Se não
        foi você, redefina a senha agora.
      </Paragraph>
    </EmailLayout>
  )
}
