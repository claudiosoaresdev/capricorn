import type { TemplateData } from '../types.ts'
import { CodeBox, EmailLayout, Muted, Paragraph } from './layout.tsx'

export const subject = () => 'Seu código para entrar'

/** "482913" vira "482 913", mais fácil de ler e de digitar. */
const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

export function LoginCode({
  name,
  code,
  requestedAt,
  deviceName,
}: TemplateData['login-code']) {
  return (
    <EmailLayout
      preview={`Seu código: ${spaced(code)}`}
      title="Seu código para entrar"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>Use este código para entrar no Capricorn:</Paragraph>
      <CodeBox>{spaced(code)}</CodeBox>
      <Paragraph>
        Vale por 10 minutos e um uso. Se não foi você, ignore: ninguém entra sem
        o código.
      </Paragraph>
      <Muted>
        Pedido às {requestedAt} · {deviceName}
      </Muted>
    </EmailLayout>
  )
}
