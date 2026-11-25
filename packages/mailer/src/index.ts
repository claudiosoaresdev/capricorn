export { createMailer } from './mailer.ts'
export { renderTemplate, TEMPLATE_NAMES } from './templates/render.ts'
export { InMemoryTransport } from './transports/in-memory.transport.ts'
export type {
  Mailer,
  MailMessage,
  MailTransport,
  RenderedEmail,
  TemplateData,
  TemplateName,
} from './types.ts'
