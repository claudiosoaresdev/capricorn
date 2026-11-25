import type { ChatNotifierPort } from '../../../application/ports/outbound/chat-notifier.port.js'

/** Notificador provisório: escreve no log. Troque por Telegram/Slack. */
export class LogNotifier implements ChatNotifierPort {
  private readonly write: (line: string) => void

  constructor(write: (line: string) => void) {
    this.write = write
  }

  async notify(message: string): Promise<void> {
    this.write(`[notify] ${message}`)
  }
}
