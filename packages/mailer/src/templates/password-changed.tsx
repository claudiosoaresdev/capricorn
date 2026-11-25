import type { TemplateData } from '../types.ts'
import { EmailLayout, Paragraph } from './layout.tsx'

export const subject = () => 'Sua senha foi alterada'

export function PasswordChanged({ name }: TemplateData['password-changed']) {
  return (
    <EmailLayout
      preview="A senha da sua conta foi alterada."
      title="Sua senha foi alterada"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        A senha da sua conta foi alterada. Todos os aparelhos saíram, inclusive
        o celular.
      </Paragraph>
      <Paragraph>
        Se não foi você, redefina a senha agora. Este e-mail não tem link para
        entrar.
      </Paragraph>
    </EmailLayout>
  )
}
