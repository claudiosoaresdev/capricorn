/** O pedido não cabe no estado atual (409), com o código da spec de agentes (14.1). */
export class ConflictError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ConflictError'
  }
}

/** O pedido está bem formado, mas a regra de negócio recusa (422), com o código da spec (14.1). */
export class UnprocessableError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'UnprocessableError'
  }
}

/** O recurso existiu, mas não vale mais (410), ex.: pedido do Sua vez expirado. */
export class GoneError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'GoneError'
  }
}
