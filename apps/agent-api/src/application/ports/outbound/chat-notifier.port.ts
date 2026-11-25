/** Canal de saída para o usuário (Telegram, Slack, WhatsApp...). */
export interface ChatNotifierPort {
  notify(message: string): Promise<void>
}
