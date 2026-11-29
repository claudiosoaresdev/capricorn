import { describe, expect, it } from 'vitest'

import type { RankPolicy } from '@capricorn/database'

import { permissionsFor } from './agent-permissions.js'

const OPERATOR_POLICY: RankPolicy = {
  rank: 'OPERATOR',
  allowedActions: ['READ', 'EDIT'],
  deniedActions: ['PUSH'],
  approvalActions: ['RUN_COMMAND'],
}

const deps = (
  policies: RankPolicy[],
  exceptions: {
    action: 'EDIT' | 'MERGE' | 'PUSH'
    grantedAtRank: 'OPERATOR'
  }[] = [],
) => ({
  projects: { findRankPolicies: async () => policies },
  permissionExceptions: {
    listActive: async (agentId: string, projectId: string) =>
      exceptions.map((e, i) => ({
        id: `e${i}`,
        agentId,
        projectId,
        grantedById: 'u-ana',
        createdAt: new Date(0),
        ...e,
      })),
  },
})

describe('permissionsFor', () => {
  it('Operador com Rodar em ! e Push em —: ler e editar sozinho, rodar e merge pedem, push não pode', async () => {
    const permissions = await permissionsFor(
      deps([
        {
          rank: 'RECRUIT',
          allowedActions: ['READ'],
          deniedActions: ['EDIT'],
          approvalActions: [],
        },
        OPERATOR_POLICY,
      ]),
      { agentId: 'agent-1', rank: 'operator', projectId: 'p1' },
    )

    expect(permissions).toEqual({
      READ: 'allow',
      EDIT: 'allow',
      RUN_COMMAND: 'ask',
      PUSH: 'deny',
      MERGE: 'ask',
    })
  })

  it('projeto sem a linha do rank: vale só o padrão do rank', async () => {
    expect(
      await permissionsFor(deps([]), {
        agentId: 'agent-1',
        rank: 'specialist',
        projectId: 'p1',
      }),
    ).toEqual({
      READ: 'allow',
      EDIT: 'allow',
      RUN_COMMAND: 'allow',
      PUSH: 'ask',
      MERGE: 'ask',
    })
  })

  it('exceção ativa libera o que pediria a Sua vez', async () => {
    expect(
      await permissionsFor(
        deps(
          [OPERATOR_POLICY],
          [{ action: 'MERGE', grantedAtRank: 'OPERATOR' }],
        ),
        { agentId: 'agent-1', rank: 'operator', projectId: 'p1' },
      ),
    ).toMatchObject({ MERGE: 'allow', RUN_COMMAND: 'ask' })
  })

  it('Recruta com ✓ em Editar no projeto: edita sozinho, acima do rank', async () => {
    expect(
      await permissionsFor(
        deps([
          {
            rank: 'RECRUIT',
            allowedActions: ['EDIT'],
            deniedActions: [],
            approvalActions: [],
          },
        ]),
        { agentId: 'agent-1', rank: 'recruit', projectId: 'p1' },
      ),
    ).toMatchObject({ READ: 'allow', EDIT: 'allow', RUN_COMMAND: 'ask' })
  })

  it('exceção ativa ganha do — do projeto', async () => {
    expect(
      await permissionsFor(
        deps(
          [OPERATOR_POLICY],
          [{ action: 'PUSH', grantedAtRank: 'OPERATOR' }],
        ),
        { agentId: 'agent-1', rank: 'operator', projectId: 'p1' },
      ),
    ).toMatchObject({ PUSH: 'allow' })
  })
})
