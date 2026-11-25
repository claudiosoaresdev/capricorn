import { describe, expect, it } from 'vitest'

import { decideAgentAction, defineAbilityForAgent } from './agent-ability.ts'
import type { AgentAction, AgentContext, Rank } from './types.ts'

function agent(
  rank: Rank,
  overrides: Partial<AgentContext> = {},
): AgentContext {
  return {
    kind: 'agent',
    agentId: 'a1',
    companyId: 'c1',
    rank,
    projectRestrictions: {},
    exceptions: [],
    ...overrides,
  }
}

type Row = [string, AgentContext, AgentAction, string, 'allow' | 'ask']

const rows: Row[] = [
  ['operador edita', agent('operator'), 'edit', 'p1', 'allow'],
  ['operador faz push -> ask', agent('operator'), 'push', 'p1', 'ask'],
  [
    'restrição remove ação do rank (projeto restrito)',
    agent('elite', { projectRestrictions: { p1: ['push'] } }),
    'push',
    'p1',
    'ask',
  ],
  [
    'restrição não afeta outro projeto',
    agent('elite', { projectRestrictions: { p1: ['push'] } }),
    'push',
    'p2',
    'allow',
  ],
  [
    'exceção libera ação acima do rank (projeto da exceção)',
    agent('operator', {
      exceptions: [
        { projectId: 'p1', action: 'run_command', grantedAtRank: 'operator' },
      ],
    }),
    'run_command',
    'p1',
    'allow',
  ],
  [
    'exceção não vale em outro projeto',
    agent('operator', {
      exceptions: [
        { projectId: 'p1', action: 'run_command', grantedAtRank: 'operator' },
      ],
    }),
    'run_command',
    'p2',
    'ask',
  ],
  [
    'exceção cai se o rank ficar abaixo do concedido',
    agent('recruit', {
      exceptions: [
        { projectId: 'p1', action: 'edit', grantedAtRank: 'operator' },
      ],
    }),
    'edit',
    'p1',
    'ask',
  ],
  [
    'exceção concedida em rank menor continua válida após subir',
    agent('specialist', {
      exceptions: [
        { projectId: 'p1', action: 'push', grantedAtRank: 'operator' },
      ],
    }),
    'push',
    'p1',
    'allow',
  ],
  [
    'hire é sempre ask, inclusive para a Lenda',
    agent('legend'),
    'hire',
    'p1',
    'ask',
  ],
  [
    'hire não aceita exceção',
    agent('elite', {
      exceptions: [{ projectId: 'p1', action: 'hire', grantedAtRank: 'elite' }],
    }),
    'hire',
    'p1',
    'ask',
  ],
  [
    'merge aceita exceção',
    agent('elite', {
      exceptions: [
        { projectId: 'p1', action: 'merge', grantedAtRank: 'elite' },
      ],
    }),
    'merge',
    'p1',
    'allow',
  ],
]

describe('decideAgentAction', () => {
  it.each(rows)('%s', (_name, ctx, action, projectId, expected) => {
    expect(decideAgentAction(ctx, action, projectId)).toBe(expected)
  })
})

describe('defineAbilityForAgent', () => {
  it('permite a ação padrão sobre o tipo Project', () => {
    const ability = defineAbilityForAgent(agent('recruit'))

    expect(ability.can('read', 'Project')).toBe(true)
    expect(ability.can('edit', 'Project')).toBe(false)
  })
})
