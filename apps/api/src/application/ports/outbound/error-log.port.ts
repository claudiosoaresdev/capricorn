/** Onde vai um erro que não volta para quem pediu (ex.: o passo do plano depois de gravar). */
export interface ErrorLogPort {
  error(message: string, error: unknown): void
}
