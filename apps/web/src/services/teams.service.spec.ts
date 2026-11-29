import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { marketingTeam } from '@/testing/team-fixtures'

import {
  createSquad,
  createTeam,
  moveAgent,
  setSquadLeader,
} from './teams.service'

vi.mock('@/lib/api/client', () => ({
  api: { post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}))
const post = vi.mocked(api.post)
const put = vi.mocked(api.put)
const patch = vi.mocked(api.patch)

describe('teams.service', () => {
  beforeEach(() => {
    post.mockReset()
    put.mockReset()
    patch.mockReset()
  })

  it('cria a equipe de um setor', async () => {
    post.mockResolvedValueOnce({ data: marketingTeam([]) })
    await expect(createTeam('c 1', 'marketing')).resolves.toEqual(
      marketingTeam([]),
    )
    expect(post).toHaveBeenCalledWith('/companies/c%201/teams', {
      sector: 'marketing',
    })
  })

  it('cria o squad e devolve o id', async () => {
    post.mockResolvedValueOnce({ data: { id: 's9' } })
    const input = {
      teamId: 't1',
      name: 'Squad Mídia paga',
      memberIds: ['a2'],
      monthlyLimitUsd: 80,
    }
    await expect(createSquad('c1', input)).resolves.toEqual({ id: 's9' })
    expect(post).toHaveBeenCalledWith('/companies/c1/squads', input)
  })

  it('define o líder (automático ou escolhido)', async () => {
    put.mockResolvedValueOnce({ data: marketingTeam() })
    await expect(
      setSquadLeader('c1', 's 1', { mode: 'manual', agentId: 'a4' }),
    ).resolves.toEqual(marketingTeam())
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s%201/leader', {
      mode: 'manual',
      agentId: 'a4',
    })
  })

  it('move o agente para outro squad', async () => {
    patch.mockResolvedValueOnce({ data: { id: 'a3' } })
    await expect(moveAgent('c1', 'a 3', 's2')).resolves.toEqual({ id: 'a3' })
    expect(patch).toHaveBeenCalledWith('/companies/c1/agents/a%203', {
      squadId: 's2',
    })
  })
})
