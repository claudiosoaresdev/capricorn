import { type CloudCommand, runnerRequestTtlMs } from '@capricorn/agents'
import type { PersonAbility } from '@capricorn/authz'
import type { RunnerRequestRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import type { RunHub } from '../services/run-hub.js'
import {
  assertCanOpenProject,
  findOnlineRunner,
  type OnlineRunnerDeps,
} from './get-my-runner.use-case.js'

export const RUNNER_OFFLINE_MESSAGE =
  'Ligue o runner neste computador para abrir uma pasta.'

/** O que vai em cada pedido (gravado no `payload` e copiado no comando). */
export type RunnerRequestInput =
  | { kind: 'pick'; payload: Record<string, never> }
  | { kind: 'inspect'; payload: { path: string } }
  | {
      kind: 'link'
      payload: { projectId: string; companyId: string; path: string }
    }

export type SendRunnerRequestInput = {
  runnerId: string
  userId: string
  companyId: string
} & RunnerRequestInput

export interface SendRunnerRequestDeps {
  readonly runnerRequests: Pick<RunnerRequestRepository, 'create' | 'complete'>
  readonly hub: Pick<RunHub, 'send'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export type CreateRunnerRequestDeps = SendRunnerRequestDeps & OnlineRunnerDeps

/** O comando do pedido; o envelope usa o próprio id do pedido. */
function commandOf(requestId: string, input: RunnerRequestInput): CloudCommand {
  switch (input.kind) {
    case 'pick':
      return {
        id: requestId,
        type: 'folder.pick',
        payload: { type: 'folder.pick', requestId },
      }
    case 'inspect':
      return {
        id: requestId,
        type: 'folder.inspect',
        payload: { type: 'folder.inspect', requestId, ...input.payload },
      }
    case 'link':
      return {
        id: requestId,
        type: 'project.link',
        payload: { type: 'project.link', requestId, ...input.payload },
      }
  }
}

/**
 * Grava o pedido (`pending`, vence em `runnerRequestTtlMs(kind)`) e entrega na hora ao runner.
 * Não entra na fila de `CloudCommand`: se a entrega falha, o pedido termina `failed` com
 * `runner_offline` e sai 409 (abrir um seletor horas depois não faz sentido).
 */
export async function sendRunnerRequest(
  deps: SendRunnerRequestDeps,
  input: SendRunnerRequestInput,
): Promise<{ id: string }> {
  const { runnerId, userId, companyId } = input
  const id = deps.ids.next()
  const now = deps.clock.now()
  await deps.runnerRequests.create({
    id,
    runnerId,
    userId,
    companyId,
    kind: input.kind,
    payload: input.payload,
    createdAt: now,
    expiresAt: new Date(now.getTime() + runnerRequestTtlMs(input.kind)),
  })
  if (!deps.hub.send(runnerId, commandOf(id, input))) {
    await deps.runnerRequests.complete(
      id,
      runnerId,
      {
        status: 'failed',
        errorCode: 'runner_offline',
        errorMessage: RUNNER_OFFLINE_MESSAGE,
      },
      now,
    )
    throw new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE)
  }
  return { id }
}

/**
 * Pedido da janela "Abrir projeto" ao runner ligado da pessoa: abrir o seletor de pastas
 * (`pick`) ou ler uma pasta (`inspect`). A resposta chega pelo `runner.reply` e a web consulta
 * com `GetRunnerRequest`.
 */
export class CreateRunnerRequest {
  constructor(private readonly deps: CreateRunnerRequestDeps) {}

  async execute(input: {
    ability: PersonAbility
    userId: string
    companyId: string
    request: { kind: 'pick' } | { kind: 'inspect'; path: string }
  }): Promise<{ id: string }> {
    assertCanOpenProject(input.ability)
    const { userId, companyId, request } = input
    const runner = await findOnlineRunner(this.deps, userId, companyId)
    if (!runner) {
      throw new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE)
    }
    const base = { runnerId: runner.id, userId, companyId }
    return sendRunnerRequest(
      this.deps,
      request.kind === 'pick'
        ? { ...base, kind: 'pick', payload: {} }
        : { ...base, kind: 'inspect', payload: { path: request.path } },
    )
  }
}
