import type { Rank } from '@capricorn/authz'

import { squadLeader } from './roles.ts'
import { type Sector, SECTOR_LABELS } from './sectors.ts'

export const LEADER_MODES = ['auto', 'manual'] as const
export type LeaderMode = (typeof LEADER_MODES)[number]

/**
 * Líder do squad: o escolhido por Dono/Admin quando ainda é do squad e a função
 * lidera; senão o automático (maior rank, empate pelo contratado primeiro).
 */
export function effectiveSquadLeader<
  T extends { id: string; rank: Rank; canLeadSquad: boolean; hiredAt: Date },
>(
  members: readonly T[],
  pin: { mode: LeaderMode; leaderId: string | null },
): T | undefined {
  if (pin.mode === 'manual') {
    const pinned = members.find((member) => member.id === pin.leaderId)
    if (pinned?.canLeadSquad) return pinned
  }
  return squadLeader(members)
}

export const MANAGE_TEAMS_FORBIDDEN_MESSAGE =
  'Só Dono e Admin mudam equipes e squads.'

export const SQUAD_OTHER_TEAM_MESSAGE =
  'Só squads da mesma equipe. Para mudar de setor, contrate na outra equipe.'

export const NOT_SQUAD_MEMBER_MESSAGE = 'Este agente não está neste squad.'

export function teamExistsMessage(sector: Sector): string {
  return `Já existe uma equipe de ${SECTOR_LABELS[sector]}.`
}

export function roleCannotLeadMessage(name: string): string {
  return `A função de ${name} não lidera.`
}
