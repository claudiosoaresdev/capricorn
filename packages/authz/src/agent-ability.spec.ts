import { subject } from '@casl/ability'
import { describe, expect, it } from 'vitest'

import { decideAgentAction, defineAbilityForAgent } from './agent-ability.ts'
import type { AgentAction, AgentContext, AgentDecision, Rank } from './types.ts'

function agent(
  rank: Rank,
  overrides: Partial<AgentContext> = {},
): AgentContext {
  return {
    kind: 'agent',
    agentId: 'a1',
    companyId: 'c1',
    rank,
    projectPolicies: {},
    exceptions: [],
    ...overrides,
  }
}

type Row = [string, AgentContext, AgentAction, string, AgentDecision]

const rows: Row[] = [
  ['operador edita', agent('operator'), 'edit', 'p1', 'allow'],
  ['operador faz push -> ask', agent('operator'), 'push', 'p1', 'ask'],
  [
    'restrição remove ação do rank (projeto restrito)',
    agent('elite', { projectPolicies: { p1: { denied: [], ask: ['push'] } } }),
    'push',
    'p1',
    'ask',
  ],
  [
    'restrição não afeta outro projeto',
    agent('elite', { projectPolicies: { p1: { denied: [], ask: ['push'] } } }),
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
  [
    'ask do projeto com exceção ativa -> allow',
    agent('specialist', {
      projectPolicies: { p1: { denied: [], ask: ['push'] } },
      exceptions: [
        { projectId: 'p1', action: 'push', grantedAtRank: 'specialist' },
      ],
    }),
    'push',
    'p1',
    'allow',
  ],
  [
    'ask do projeto com exceção de rank atual menor -> ask',
    agent('operator', {
      projectPolicies: { p1: { denied: [], ask: ['push'] } },
      exceptions: [
        { projectId: 'p1', action: 'push', grantedAtRank: 'specialist' },
      ],
    }),
    'push',
    'p1',
    'ask',
  ],
  [
    'denied do projeto ganha de exceção -> deny',
    agent('operator', {
      projectPolicies: { p1: { denied: ['edit'], ask: [] } },
      exceptions: [
        { projectId: 'p1', action: 'edit', grantedAtRank: 'operator' },
      ],
    }),
    'edit',
    'p1',
    'deny',
  ],
  [
    'denied do projeto vale para ação fora do rank -> deny',
    agent('recruit', {
      projectPolicies: { p1: { denied: ['push'], ask: [] } },
    }),
    'push',
    'p1',
    'deny',
  ],
  [
    'denied vale mesmo para hire -> deny',
    agent('legend', {
      projectPolicies: { p1: { denied: ['hire'], ask: [] } },
    }),
    'hire',
    'p1',
    'deny',
  ],
  [
    'denied não afeta outro projeto',
    agent('elite', {
      projectPolicies: { p1: { denied: ['push'], ask: [] } },
    }),
    'push',
    'p2',
    'allow',
  ],
  [
    'recruta run_command sem nada -> ask',
    agent('recruit'),
    'run_command',
    'p1',
    'ask',
  ],
  [
    'exceção de outra ação não libera -> ask',
    agent('operator', {
      exceptions: [
        { projectId: 'p1', action: 'edit', grantedAtRank: 'operator' },
      ],
    }),
    'push',
    'p1',
    'ask',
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

  it('ignora exceção concedida em rank acima do atual', () => {
    const ability = defineAbilityForAgent(
      agent('operator', {
        exceptions: [
          { projectId: 'p1', action: 'push', grantedAtRank: 'elite' },
        ],
      }),
    )

    expect(ability.can('push', subject('Project', { id: 'p1' }))).toBe(false)
  })

  it('denied e ask do projeto tiram a ação; exceção devolve só o ask', () => {
    const ability = defineAbilityForAgent(
      agent('elite', {
        projectPolicies: { p1: { denied: ['edit'], ask: ['push'] } },
        exceptions: [
          { projectId: 'p1', action: 'push', grantedAtRank: 'elite' },
          { projectId: 'p1', action: 'edit', grantedAtRank: 'elite' },
        ],
      }),
    )

    expect(ability.can('push', subject('Project', { id: 'p1' }))).toBe(true)
    expect(ability.can('edit', subject('Project', { id: 'p1' }))).toBe(false)
  })
})
