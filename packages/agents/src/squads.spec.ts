import { describe, expect, it } from 'vitest'

import {
  effectiveSquadLeader,
  LEADER_MODES,
  MANAGE_TEAMS_FORBIDDEN_MESSAGE,
  NOT_SQUAD_MEMBER_MESSAGE,
  roleCannotLeadMessage,
  SQUAD_OTHER_TEAM_MESSAGE,
  teamExistsMessage,
} from './squads.ts'

const at = (day: number) => new Date(2026, 0, day)

const members = [
  { id: 'a', rank: 'operator' as const, canLeadSquad: true, hiredAt: at(2) },
  { id: 'b', rank: 'elite' as const, canLeadSquad: true, hiredAt: at(3) },
  { id: 'c', rank: 'legend' as const, canLeadSquad: false, hiredAt: at(1) },
]

describe('effectiveSquadLeader', () => {
  it('manual leader wins when member and can lead', () => {
    expect(
      effectiveSquadLeader(members, { mode: 'manual', leaderId: 'a' })?.id,
    ).toBe('a')
  })

  it('manual leader that left the squad falls back to auto', () => {
    expect(
      effectiveSquadLeader(members, { mode: 'manual', leaderId: 'zzz' })?.id,
    ).toBe('b')
    expect(
      effectiveSquadLeader(members, { mode: 'manual', leaderId: null })?.id,
    ).toBe('b')
  })

  it('manual leader whose role cannot lead falls back to auto', () => {
    expect(
      effectiveSquadLeader(members, { mode: 'manual', leaderId: 'c' })?.id,
    ).toBe('b')
  })

  it('auto picks highest rank, tie earliest hiredAt', () => {
    const tied = [
      { id: 'x', rank: 'elite' as const, canLeadSquad: true, hiredAt: at(5) },
      { id: 'y', rank: 'elite' as const, canLeadSquad: true, hiredAt: at(4) },
    ]
    expect(
      effectiveSquadLeader(tied, { mode: 'auto', leaderId: 'x' })?.id,
    ).toBe('y')
  })

  it('no member can lead → undefined', () => {
    expect(
      effectiveSquadLeader([members[2]!], { mode: 'auto', leaderId: null }),
    ).toBeUndefined()
    expect(
      effectiveSquadLeader([members[2]!], { mode: 'manual', leaderId: 'c' }),
    ).toBeUndefined()
  })
})

describe('squad texts', () => {
  it('has the exact texts', () => {
    expect(LEADER_MODES).toEqual(['auto', 'manual'])
    expect(MANAGE_TEAMS_FORBIDDEN_MESSAGE).toBe(
      'Só Dono e Admin mudam equipes e squads.',
    )
    expect(SQUAD_OTHER_TEAM_MESSAGE).toBe(
      'Só squads da mesma equipe. Para mudar de setor, contrate na outra equipe.',
    )
    expect(teamExistsMessage('marketing')).toBe(
      'Já existe uma equipe de Marketing.',
    )
    expect(roleCannotLeadMessage('Dev front-end')).toBe(
      'A função de Dev front-end não lidera.',
    )
    expect(NOT_SQUAD_MEMBER_MESSAGE).toBe('Este agente não está neste squad.')
  })
})
