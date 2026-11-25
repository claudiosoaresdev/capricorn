import type { TemplateData } from '../types.ts'
import {
  ActionButton,
  EmailLayout,
  Muted,
  Paragraph,
  VisibleLink,
} from './layout.tsx'

export const subject = () => 'Você já tem uma conta no Capricorn'

export function AccountAlreadyExists({
  name,
  loginUrl,
  resetUrl,
}: TemplateData['account-already-exists']) {
  return (
    <EmailLayout
      preview="Alguém tentou criar uma conta com este e-mail."
      title="Você já tem uma conta no Capricorn"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        Alguém tentou criar uma conta com este e-mail, mas ela já existe. Para
        continuar, é só entrar.
      </Paragraph>
      <ActionButton href={loginUrl}>Entrar</ActionButton>
      <VisibleLink href={loginUrl} />
      <Paragraph>Esqueceu a senha? Crie uma nova:</Paragraph>
      <VisibleLink href={resetUrl} />
      <Muted>
        Se não foi você, ignore este e-mail: nada mudou na sua conta.
      </Muted>
    </EmailLayout>
  )
}
