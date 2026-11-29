import { beforeEach, describe, expect, it } from 'vitest'

import { createInMemoryAgentRepositories } from './in-memory-agent-repositories.js'

let repos: ReturnType<typeof createInMemoryAgentRepositories>

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  repos.data.rankRestrictions.set('p1', [
    {
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    },
  ])
})

describe('projects.setRankCell (em memória)', () => {
  it('move a ação entre as listas e devolve o nível anterior', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'p1',
      rank: 'OPERATOR',
      action: 'PUSH',
      level: 'allow',
    })

    expect(result).toEqual({ previous: 'deny' })
    expect(await repos.projects.findRankPolicies('p1')).toEqual([
      {
        rank: 'OPERATOR',
        allowedActions: ['READ', 'EDIT', 'PUSH'],
        deniedActions: [],
        approvalActions: ['RUN_COMMAND'],
      },
    ])
  })

  it('cria a linha do rank quando não há, com previous null', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'p1',
      rank: 'ELITE',
      action: 'EDIT',
      level: 'ask',
    })

    expect(result).toEqual({ previous: null })
    expect(await repos.projects.findRankPolicies('p1')).toContainEqual({
      rank: 'ELITE',
      allowedActions: [],
      deniedActions: [],
      approvalActions: ['EDIT'],
    })
  })

  it('cria a linha também em projeto sem nenhuma restrição', async () => {
    const result = await repos.projects.setRankCell({
      projectId: 'novo',
      rank: 'RECRUIT',
      action: 'READ',
      level: 'allow',
    })

    expect(result).toEqual({ previous: null })
    expect(await repos.projects.findRankPolicies('novo')).toHaveLength(1)
  })
})
