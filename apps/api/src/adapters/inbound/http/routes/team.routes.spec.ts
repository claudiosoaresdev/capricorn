import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import { seedTeamWorld } from '../../../../testing/team-world.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

async function personWith(role: Role): Promise<string> {
  t = await buildTestApp()
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds: [],
  })
  seedTeamWorld(t.agents)
  t.agents.data.userNames.set(userId, 'Ana')
  return (await seedSession(t.deps, { userId })).accessToken
}

const BASE = '/companies/acme'
const marketingTeamId = () => t.agents.data.squads.get('launches')!.teamId

describe('rotas de equipes e squads', () => {
  it('GET teams returns capri, effective leader and agent status', async () => {
    const token = await personWith('member')

    const response = await t.call({
      method: 'GET',
      url: `${BASE}/teams`,
      token,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json<{
      capri: unknown
      teams: {
        sector: string
        squads: { id: string; leader: unknown; createdAt: string }[]
      }[]
    }>()
    expect(body.capri).toEqual({
      id: 'capri',
      name: 'Capri',
      rank: 'legend',
      iconFace: 9,
      iconScheme: 'a',
      roleTitle: 'Diretora',
      canLeadSquad: false,
      hiredAt: '2026-11-01T00:00:00.000Z',
      status: 'new',
    })
    expect(body.teams.map((team) => team.sector)).toEqual([
      'marketing',
      'technology',
    ])
    expect(body.teams[0]!.squads[0]).toMatchObject({
      id: 'launches',
      leader: { id: 'iara', name: 'Iara', rank: 'recruit' },
      leaderMode: 'auto',
      leaderSetByName: null,
      createdByName: null,
      createdAt: '2026-11-01T00:00:00.000Z',
    })
  })

  it('member gets 403 on every mutation without writing', async () => {
    const token = await personWith('member')
    const squads = t.agents.data.squads.size

    const calls = [
      {
        method: 'POST' as const,
        url: `${BASE}/teams`,
        payload: { sector: 'finance' },
      },
      {
        method: 'POST' as const,
        url: `${BASE}/squads`,
        payload: {
          teamId: marketingTeamId(),
          name: 'Social',
          memberIds: [],
          monthlyLimitUsd: null,
        },
      },
      {
        method: 'PUT' as const,
        url: `${BASE}/squads/launches/leader`,
        payload: { mode: 'auto' },
      },
      {
        method: 'PATCH' as const,
        url: `${BASE}/agents/kim`,
        payload: { squadId: 'content' },
      },
    ]
    for (const call of calls) {
      const response = await t.call({ ...call, token })
      expect(response.statusCode).toBe(403)
      expect(response.json()).toMatchObject({ code: 'forbidden' })
    }
    expect(t.agents.data.teams.size).toBe(3)
    expect(t.agents.data.squads.size).toBe(squads)
    expect(t.agents.data.agents.get('kim')!.squadId).toBe('launches')
  })

  it('POST teams → 201 TeamView; second team for the sector → 409 team_exists', async () => {
    const token = await personWith('admin')

    const created = await t.call({
      method: 'POST',
      url: `${BASE}/teams`,
      token,
      payload: { sector: 'finance' },
    })
    const again = await t.call({
      method: 'POST',
      url: `${BASE}/teams`,
      token,
      payload: { sector: 'finance' },
    })

    expect(created.statusCode).toBe(201)
    expect(created.json()).toEqual({
      id: expect.any(String),
      sector: 'finance',
      label: 'Financeiro',
      squads: [],
    })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toEqual({
      code: 'team_exists',
      message: 'Já existe uma equipe de Financeiro.',
    })
  })

  it('POST teams for the board sector → 422 invalid_request', async () => {
    const token = await personWith('owner')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/teams`,
      token,
      payload: { sector: 'board' },
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ code: 'invalid_request' })
  })

  it('POST squads → 201 {id}, members move; duplicate name → 409; other team → 422', async () => {
    const token = await personWith('owner')
    const payload = {
      teamId: marketingTeamId(),
      name: ' Social ',
      memberIds: ['kim'],
      monthlyLimitUsd: 25.5,
    }

    const created = await t.call({
      method: 'POST',
      url: `${BASE}/squads`,
      token,
      payload,
    })
    const taken = await t.call({
      method: 'POST',
      url: `${BASE}/squads`,
      token,
      payload,
    })
    const otherTeam = await t.call({
      method: 'POST',
      url: `${BASE}/squads`,
      token,
      payload: { ...payload, name: 'Outro', memberIds: ['rui'] },
    })

    expect(created.statusCode).toBe(201)
    const { id } = created.json<{ id: string }>()
    expect(t.agents.data.agents.get('kim')!.squadId).toBe(id)
    expect(taken.statusCode).toBe(409)
    expect(taken.json()).toEqual({
      code: 'squad_name_taken',
      message: 'Já existe um squad chamado Social.',
    })
    expect(otherTeam.statusCode).toBe(422)
    expect(otherTeam.json()).toMatchObject({ code: 'squad_other_team' })
    expect(t.deps.audit.events.map((e) => e.action)).toEqual(['squad.created'])
  })

  it('POST squads with an invalid body → 422 invalid_request', async () => {
    const token = await personWith('owner')

    for (const bad of [
      { name: '   ' },
      { name: 'x'.repeat(61) },
      { monthlyLimitUsd: 0 },
      { memberIds: Array.from({ length: 21 }, (_, i) => `a${i}`) },
    ]) {
      const response = await t.call({
        method: 'POST',
        url: `${BASE}/squads`,
        token,
        payload: {
          teamId: marketingTeamId(),
          name: 'Social',
          memberIds: [],
          monthlyLimitUsd: null,
          ...bad,
        },
      })
      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ code: 'invalid_request' })
    }
  })

  it('PUT leader manual → 200 TeamView with the pin; auto goes back; errors map to 404/422', async () => {
    const token = await personWith('admin')
    const put = (squadId: string, payload: object) =>
      t.call({
        method: 'PUT',
        url: `${BASE}/squads/${squadId}/leader`,
        token,
        payload,
      })

    const pinned = await put('launches', { mode: 'manual', agentId: 'bia' })
    const auto = await put('launches', { mode: 'auto' })
    const cannot = await put('launches', { mode: 'manual', agentId: 'kim' })
    const outside = await put('launches', { mode: 'manual', agentId: 'vera' })
    const missing = await put('nada', { mode: 'auto' })

    expect(pinned.statusCode).toBe(200)
    expect(pinned.json().squads[0]).toMatchObject({
      leader: { id: 'bia' },
      leaderMode: 'manual',
      leaderSetByName: 'Ana',
    })
    expect(auto.json().squads[0]).toMatchObject({
      leader: { id: 'iara' },
      leaderMode: 'auto',
    })
    expect(cannot.statusCode).toBe(422)
    expect(cannot.json()).toEqual({
      code: 'role_cannot_lead',
      message: 'A função de Kim não lidera.',
    })
    expect(outside.statusCode).toBe(422)
    expect(outside.json()).toMatchObject({ code: 'not_squad_member' })
    expect(missing.statusCode).toBe(404)
  })

  it('PATCH agent squadId moves it; Capri → 403; other team → 422; same squad audits nothing', async () => {
    const token = await personWith('owner')
    const patch = (agentId: string, squadId: string) =>
      t.call({
        method: 'PATCH',
        url: `${BASE}/agents/${agentId}`,
        token,
        payload: { squadId },
      })

    const moved = await patch('kim', 'content')
    const same = await patch('kim', 'content')
    const capri = await patch('capri', 'launches')
    const other = await patch('kim', 'core')
    const missing = await patch('kim', 'nada')

    expect(moved.statusCode).toBe(200)
    expect(moved.json().squad).toEqual({ id: 'content', name: 'Conteúdo' })
    expect(same.statusCode).toBe(200)
    expect(capri.statusCode).toBe(403)
    expect(other.statusCode).toBe(422)
    expect(other.json()).toMatchObject({ code: 'squad_other_team' })
    expect(missing.statusCode).toBe(404)
    expect(t.deps.audit.events.map((e) => e.action)).toEqual(['agent.moved'])
  })
})
