import type { ApprovalResolvedCommand } from '@capricorn/agents'

import type { PendingApprovals } from '../pending-approvals.js'

/**
 * Entrega a decisão (da Sua vez ou da política de agora) à tool de permissão que espera.
 * Pedido desconhecido (já respondido, de outra execução ou de um runner anterior) só é
 * confirmado.
 */
export class ResolveApproval {
  constructor(private readonly pending: PendingApprovals) {}

  execute(command: ApprovalResolvedCommand): Promise<void> {
    this.pending.resolve(command.payload)
    return Promise.resolve()
  }
}
