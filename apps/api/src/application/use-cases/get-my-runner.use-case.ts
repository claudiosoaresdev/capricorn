import { AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { RunnerRecord, RunnerRepository } from '@capricorn/database'

import type { RunHub } from '../services/run-hub.js'

export type MyRunner = { id: string; name: string; online: true }

export interface OnlineRunnerDeps {
  readonly runners: Pick<RunnerRepository, 'findLatestByUser'>
  readonly hub: Pick<RunHub, 'isOnline'>
}

/** Só Dono e Admin abrem uma pasta como projeto (`create Project`). */
export function assertCanOpenProject(ability: PersonAbility): void {
  if (!ability.can('create', 'Project')) {
    throw new AuthError('forbidden', 'Só Dono ou Admin abre projetos.')
  }
}

/**
 * O runner **da própria pessoa** nesta empresa que está ligado agora; com vários, o de
 * `lastSeenAt` mais recente. `null` se nenhum está ligado.
 */
export async function findOnlineRunner(
  deps: OnlineRunnerDeps,
  userId: string,
  companyId: string,
): Promise<RunnerRecord | null> {
  const runners = await deps.runners.findLatestByUser(userId, [companyId])
  return runners.find((runner) => deps.hub.isOnline(runner.id)) ?? null
}

/** O runner ligado da pessoa, para a janela "Abrir projeto" saber se pode pedir uma pasta. */
export class GetMyRunner {
  constructor(private readonly deps: OnlineRunnerDeps) {}

  async execute(input: {
    ability: PersonAbility
    userId: string
    companyId: string
  }): Promise<MyRunner | null> {
    assertCanOpenProject(input.ability)
    const runner = await findOnlineRunner(
      this.deps,
      input.userId,
      input.companyId,
    )
    return runner && { id: runner.id, name: runner.name, online: true }
  }
}
