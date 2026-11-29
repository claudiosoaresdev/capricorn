/**
 * Relança os erros de uma rodada (varredor): nenhum, nada; um, como está; vários, juntos num
 * `AggregateError` com a mensagem dada.
 */
export function throwAll(errors: readonly unknown[], message: string): void {
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) throw new AggregateError(errors, message)
}
