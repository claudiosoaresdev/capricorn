import { renderTemplate } from './templates/render.ts'
import type {
  Mailer,
  MailMessage,
  MailTransport,
  TemplateName,
} from './types.ts'

export function createMailer(options: {
  transport: MailTransport
  from: string
}): Mailer {
  return {
    async send<T extends TemplateName>(message: MailMessage<T>) {
      const rendered = await renderTemplate(message.template, message.data)
      return options.transport.deliver({
        from: options.from,
        to: message.to,
        ...rendered,
      })
    },
  }
}
