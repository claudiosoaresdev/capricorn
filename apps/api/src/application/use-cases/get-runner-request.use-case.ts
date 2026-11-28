import type { RunnerRequestKind, RunnerRequestStatus } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type { RunnerRequestRepository } from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'

export type RunnerRequestView = {
  id: string
  kind: RunnerRequestKind
  status: RunnerRequestStatus
  result: unknown
  error: { code: string; message: string } | null
}

export interface GetRunnerRequestDeps {
  readonly runnerRequests: Pick<RunnerRequestRepository, 'findById'>
  readonly clock: ClockPort
}

/**
 * Situação de um pedido ao runner, que a web consulta a cada 1 s. Só a pessoa que pediu, na
 * mesma empresa, vê (senão 404). `pending` depois do prazo sai como `expired`: o runner caiu
 * no meio e a web para de esperar.
 */
export class GetRunnerRequest {
  constructor(private readonly deps: GetRunnerRequestDeps) {}

  async execute(input: {
    userId: string
    companyId: string
    id: string
  }): Promise<RunnerRequestView> {
    const request = await this.deps.runnerRequests.findById(input.id)
    if (
      request?.userId !== input.userId ||
      request.companyId !== input.companyId
    ) {
      throw new AuthError('not_found', 'Pedido não encontrado.')
    }
    const expired =
      request.status === 'pending' && request.expiresAt <= this.deps.clock.now()
    return {
      id: request.id,
      kind: request.kind as RunnerRequestKind,
      status: expired ? 'expired' : (request.status as RunnerRequestStatus),
      result: request.result,
      error:
        request.errorCode === null
          ? null
          : { code: request.errorCode, message: request.errorMessage ?? '' },
    }
  }
}
