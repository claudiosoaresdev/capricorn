import type { Resend } from 'resend'

import type { MailTransport, RenderedEmail } from '../types.ts'

/** Entrega pela API do Resend (produção). */
export class ResendTransport implements MailTransport {
  private readonly client: Pick<Resend, 'emails'>

  constructor(client: Pick<Resend, 'emails'>) {
    this.client = client
  }

  async deliver(input: { from: string; to: string } & RenderedEmail) {
    const { data, error } = await this.client.emails.send({
      from: input.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    })
    if (error) throw new Error(error.message)
    return { id: data.id }
  }
}
