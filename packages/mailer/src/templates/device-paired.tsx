import type { TemplateData } from '../types.ts'
import { EmailLayout, Paragraph } from './layout.tsx'

export const subject = () => 'Novo celular conectado'

export function DevicePaired({
  name,
  deviceName,
}: TemplateData['device-paired']) {
  return (
    <EmailLayout
      preview={`${deviceName} entrou na sua conta.`}
      title="Novo celular conectado"
    >
      <Paragraph>Oi, {name}</Paragraph>
      <Paragraph>
        {deviceName} foi conectado à sua conta pelo QR de um computador.
      </Paragraph>
      <Paragraph>
        Se não foi você, redefina a senha agora e saia do aparelho em
        Configurações › Aparelhos.
      </Paragraph>
    </EmailLayout>
  )
}
