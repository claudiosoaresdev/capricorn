/** Saída de log do runner (mensagens pt-BR para quem roda no terminal). */
export interface Logger {
  info(message: string): void
  warn(message: string): void
  error(message: string): void
}

/** Logger que escreve no stderr (o stdout fica para as respostas da CLI). */
export const consoleLogger: Logger = {
  info: (message) => console.error(message),
  warn: (message) => console.error(message),
  error: (message) => console.error(message),
}
