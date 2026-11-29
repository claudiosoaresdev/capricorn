import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { SpendingRepository } from '@capricorn/database'

import { UnprocessableError } from '../errors.js'
import {
  type GetSpendingDeps,
  loadSpendingView,
  type SpendingView,
} from './get-spending.use-case.js'

export const LIMIT_FORBIDDEN_MESSAGE = 'Só Dono ou Admin mudam limites.'
export const SQUAD_NOT_FOUND_MESSAGE = 'Squad não encontrado.'

const usdFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** `US$ 1.234,50`. */
export const formatUsd = (amount: number) => `US$ ${usdFormat.format(amount)}`

export const limitAboveCompanyMessage = (companyLimitUsd: number) =>
  `Não pode passar de ${formatUsd(companyLimitUsd)}, o limite da empresa.`

/**
 * O limite de um squad não passa do da empresa (sem limite da empresa, passa tudo): senão 422
 * `limit_above_company`.
 */
export async function assertSquadLimitFits(
  deps: { readonly spending: Pick<SpendingRepository, 'listLimits'> },
  companyId: string,
  limitUsd: number,
): Promise<void> {
  const limits = await deps.spending.listLimits(companyId)
  const companyLimit = limits.find((l) => l.squadId === null)
  if (companyLimit && limitUsd > companyLimit.amountUsd) {
    throw new UnprocessableError(
      'limit_above_company',
      limitAboveCompanyMessage(companyLimit.amountUsd),
    )
  }
}

export interface SetSpendingLimitDeps extends GetSpendingDeps {
  readonly spending: GetSpendingDeps['spending'] &
    Pick<SpendingRepository, 'setLimit'>
  readonly audit: AuditLog
}

export interface SetSpendingLimitInput {
  readonly ability: PersonAbility
  readonly userId: string
  readonly companyId: string
  /** `null`: o limite da empresa. */
  readonly squadId: string | null
  /** `null` apaga o limite (fica ilimitado). A rota limita a 0,01–1.000.000, com 2 casas. */
  readonly amountUsd: number | null
}

/**
 * Muda o limite do mês da empresa ou de um squad (spec 14.2). Só Dono e Admin. O do squad não
 * passa do da empresa; baixar o da empresa abaixo de algum squad pode (vale o primeiro que
 * bater). Audita `limit.updated` com o valor de antes e o de agora.
 */
export class SetSpendingLimit {
  constructor(private readonly deps: SetSpendingLimitDeps) {}

  async execute(input: SetSpendingLimitInput): Promise<SpendingView> {
    const { companyId, squadId, amountUsd } = input
    if (input.ability.cannot('update', 'Budget')) {
      throw new AuthError('forbidden', LIMIT_FORBIDDEN_MESSAGE)
    }
    if (squadId !== null) {
      await this.assertSquadOfCompany(companyId, squadId)
      if (amountUsd !== null) {
        await assertSquadLimitFits(this.deps, companyId, amountUsd)
      }
    }

    const { previousUsd } = await this.deps.spending.setLimit({
      companyId,
      squadId,
      amountUsd,
      userId: input.userId,
      now: this.deps.clock.now(),
    })
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'limit.updated',
      subjectType: squadId === null ? 'Company' : 'Squad',
      subjectId: squadId ?? companyId,
      outcome: 'success',
      metadata: {
        scope: squadId === null ? 'company' : 'squad',
        ...(squadId !== null && { squadId }),
        fromUsd: previousUsd,
        toUsd: amountUsd,
      },
    })
    return loadSpendingView(this.deps, companyId)
  }

  /** Squad de outra empresa (ou inexistente) → 404, como se não existisse. */
  private async assertSquadOfCompany(
    companyId: string,
    squadId: string,
  ): Promise<void> {
    const teams = await this.deps.teams.listTree(companyId)
    const found = teams.some((team) =>
      team.squads.some((squad) => squad.id === squadId),
    )
    if (!found) throw new AuthError('not_found', SQUAD_NOT_FOUND_MESSAGE)
  }
}
