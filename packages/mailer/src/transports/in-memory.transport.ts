import type { MailTransport, RenderedEmail } from '../types.ts'

/** Guarda os e-mails na memória: para testes e para o desenvolvimento local. */
export class InMemoryTransport implements MailTransport {
  readonly sent: ({ from: string; to: string } & RenderedEmail)[] = []

  async deliver(input: { from: string; to: string } & RenderedEmail) {
    this.sent.push(input)
    return { id: String(this.sent.length) }
  }
}
