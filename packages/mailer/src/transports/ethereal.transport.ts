import type { SentMessageInfo, Transporter } from 'nodemailer'
import nodemailer from 'nodemailer'

import type { MailTransport, RenderedEmail } from '../types.ts'

/** Entrega pelo SMTP de teste do Ethereal e devolve o link de visualização. */
export class EtherealTransport implements MailTransport {
  private readonly deps: {
    transporter: Pick<Transporter, 'sendMail'>
    getPreviewUrl: (info: SentMessageInfo) => string | false
  }

  constructor(deps: {
    transporter: Pick<Transporter, 'sendMail'>
    getPreviewUrl: (info: SentMessageInfo) => string | false
  }) {
    this.deps = deps
  }

  async deliver(input: { from: string; to: string } & RenderedEmail) {
    const info = await this.deps.transporter.sendMail(input)
    const previewUrl = this.deps.getPreviewUrl(info)
    return previewUrl
      ? { id: String(info.messageId), previewUrl }
      : { id: String(info.messageId) }
  }
}

export async function createEtherealTransport(
  credentials?: { user: string; pass: string },
  deps: Pick<
    typeof nodemailer,
    'createTestAccount' | 'createTransport' | 'getTestMessageUrl'
  > = nodemailer,
): Promise<EtherealTransport> {
  const auth = credentials ?? (await deps.createTestAccount())
  const transporter = deps.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    auth: { user: auth.user, pass: auth.pass },
  })
  return new EtherealTransport({
    transporter,
    getPreviewUrl: (info) => deps.getTestMessageUrl(info),
  })
}
