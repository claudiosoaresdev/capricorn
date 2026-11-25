/**
 * Limites das transações interativas. O padrão do Prisma (2 s para abrir, 5 s para
 * terminar) estoura com o pool ocupado ou com o `SELECT … FOR UPDATE` do último Dono
 * esperando a outra transação; aqui a espera é maior antes de desistir.
 */
export const INTERACTIVE_TRANSACTION = {
  maxWait: 10_000,
  timeout: 15_000,
} as const
