export class DomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DomainError'
  }
}

export class InvalidTaskTransitionError extends DomainError {
  constructor(from: string, to: string) {
    super(`Transição de tarefa inválida: ${from} → ${to}`)
    this.name = 'InvalidTaskTransitionError'
  }
}

export class TaskNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Tarefa não encontrada: ${id}`)
    this.name = 'TaskNotFoundError'
  }
}
