export type { TransportConfig, TransportFactories } from './create-transport.ts'
export { createTransport } from './create-transport.ts'
export { createMailer } from './mailer.ts'
export { renderTemplate, TEMPLATE_NAMES } from './templates/render.ts'
export {
  createEtherealTransport,
  EtherealTransport,
} from './transports/ethereal.transport.ts'
export { InMemoryTransport } from './transports/in-memory.transport.ts'
export { ResendTransport } from './transports/resend.transport.ts'
export type {
  Mailer,
  MailMessage,
  MailTransport,
  RenderedEmail,
  TemplateData,
  TemplateName,
} from './types.ts'
