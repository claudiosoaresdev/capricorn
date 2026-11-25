import type { TemplateData } from '../types.ts'
import {
  ActionButton,
  EmailLayout,
  Muted,
  Paragraph,
  VisibleLink,
} from './layout.tsx'

export const subject = ({ inviterName, companyName }: TemplateData['invite']) =>
  `${inviterName} convidou você para ${companyName}`

const ROLE_LABEL = { admin: 'Admin', member: 'Membro' } as const

export function Invite(data: TemplateData['invite']) {
  const { inviterName, companyName, role, url } = data
  return (
    <EmailLayout preview={subject(data)} title={subject(data)}>
      <Paragraph>Oi</Paragraph>
      <Paragraph>
        {inviterName} convidou você para {companyName} como {ROLE_LABEL[role]}.
      </Paragraph>
      <ActionButton href={url}>Aceitar convite</ActionButton>
      <VisibleLink href={url} />
      <Muted>
        O convite vale por 7 dias. Se não esperava por isso, ignore este e-mail.
      </Muted>
    </EmailLayout>
  )
}
