import { DomainError } from '../errors/domain-error.js'

declare const brand: unique symbol

export type TaskId = string & { readonly [brand]: 'TaskId' }

export function createTaskId(value: string): TaskId {
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    throw new DomainError('TaskId não pode ser vazio')
  }
  return trimmed as TaskId
}
