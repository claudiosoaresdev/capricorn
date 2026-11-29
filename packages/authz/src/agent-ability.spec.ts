import { subject } from '@casl/ability'
import { describe, expect, it } from 'vitest'

import { decideAgentAction, defineAbilityForAgent } from './agent-ability.ts'
import type {
  AgentAction,
  AgentContext,
  AgentDecision,
  ProjectPolicy,
  Rank,
} from './types.ts'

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
    agent('elite', {
      projectPolicies: { p1: { allowed: [], denied: [], ask: ['push'] } },
    }),
    'push',
    'p1',
    'ask',
  ],
  [
    'restrição não afeta outro projeto',
    agent('elite', {
      projectPolicies: { p1: { allowed: [], denied: [], ask: ['push'] } },
    }),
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
      projectPolicies: { p1: { allowed: [], denied: [], ask: ['push'] } },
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
      projectPolicies: { p1: { allowed: [], denied: [], ask: ['push'] } },
      exceptions: [
        { projectId: 'p1', action: 'push', grantedAtRank: 'specialist' },
      ],
    }),
    'push',
    'p1',
    'ask',
  ],
  [
    'exceção ativa ganha do denied do projeto -> allow',
    agent('recruit', {
      projectPolicies: { p1: { allowed: [], denied: ['edit'], ask: [] } },
      exceptions: [
        { projectId: 'p1', action: 'edit', grantedAtRank: 'recruit' },
      ],
    }),
    'edit',
    'p1',
    'allow',
  ],
  [
    'exceção concedida acima do rank atual não ganha do denied -> deny',
    agent('recruit', {
      projectPolicies: { p1: { allowed: [], denied: ['edit'], ask: [] } },
      exceptions: [
        { projectId: 'p1', action: 'edit', grantedAtRank: 'operator' },
      ],
    }),
    'edit',
    'p1',
    'deny',
  ],
  [
    'recruta com allowed edit no projeto -> allow',
    agent('recruit', {
      projectPolicies: { p1: { allowed: ['edit'], denied: [], ask: [] } },
    }),
    'edit',
    'p1',
    'allow',
  ],
  [
    'hire continua ask mesmo com allowed e exceção',
    agent('legend', {
      projectPolicies: { p1: { allowed: ['hire'], denied: [], ask: [] } },
      exceptions: [
        { projectId: 'p1', action: 'hire', grantedAtRank: 'legend' },
      ],
    }),
    'hire',
    'p1',
    'ask',
  ],
  [
    'denied do projeto vale para ação fora do rank -> deny',
    agent('recruit', {
      projectPolicies: { p1: { allowed: [], denied: ['push'], ask: [] } },
    }),
    'push',
    'p1',
    'deny',
  ],
  [
    'hire é ask mesmo com denied (hire sai antes)',
    agent('legend', {
      projectPolicies: { p1: { allowed: [], denied: ['hire'], ask: [] } },
    }),
    'hire',
    'p1',
    'ask',
  ],
  [
    'denied não afeta outro projeto',
    agent('elite', {
      projectPolicies: { p1: { allowed: [], denied: ['push'], ask: [] } },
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

  it('denied e ask do projeto tiram a ação; exceção ativa devolve as duas', () => {
    const ability = defineAbilityForAgent(
      agent('elite', {
        projectPolicies: {
          p1: { allowed: [], denied: ['edit'], ask: ['push'] },
        },
        exceptions: [
          { projectId: 'p1', action: 'push', grantedAtRank: 'elite' },
          { projectId: 'p1', action: 'edit', grantedAtRank: 'elite' },
        ],
      }),
    )

    expect(ability.can('push', subject('Project', { id: 'p1' }))).toBe(true)
    expect(ability.can('edit', subject('Project', { id: 'p1' }))).toBe(true)
  })
})

describe('política antiga sem entradas allowed', () => {
  const DEFAULT: Record<Rank, AgentAction[]> = {
    recruit: ['read'],
    operator: ['read', 'edit'],
    specialist: ['read', 'edit', 'run_command'],
    elite: ['read', 'edit', 'run_command', 'push'],
    legend: ['read', 'edit', 'run_command', 'push', 'merge', 'plan', 'hire'],
  }
  const actions: AgentAction[] = [
    'read',
    'edit',
    'run_command',
    'push',
    'merge',
    'plan',
    'hire',
  ]

  it.each(Object.entries(DEFAULT) as [Rank, AgentAction[]][])(
    'tabela do rank %s',
    (rank, allowedByRank) => {
      for (const action of actions) {
        expect(decideAgentAction(agent(rank), action, 'p1')).toBe(
          allowedByRank.includes(action) && action !== 'hire' ? 'allow' : 'ask',
        )
      }
    },
  )
})

describe('consistência entre defineAbilityForAgent e decideAgentAction', () => {
  const ranks: Rank[] = ['recruit', 'operator', 'specialist', 'elite', 'legend']
  const actions: AgentAction[] = [
    'read',
    'edit',
    'run_command',
    'push',
    'merge',
    'plan',
    'hire',
  ]
  const policies = [
    { allowed: [], denied: [], ask: [] },
    { allowed: ['edit'], denied: [], ask: [] },
    { allowed: [], denied: ['edit'], ask: [] },
    { allowed: [], denied: [], ask: ['push'] },
    { allowed: ['hire'], denied: ['merge'], ask: ['push'] },
  ] satisfies ProjectPolicy[]

  it('can ⇔ allow para todo rank x ação x política x exceção', () => {
    for (const rank of ranks) {
      for (const policy of policies) {
        for (const exceptions of [
          [],
          ...actions.flatMap((action) =>
            ranks.map((grantedAtRank) => [
              { projectId: 'p1', action, grantedAtRank },
            ]),
          ),
        ]) {
          const ctx = agent(rank, {
            projectPolicies: { p1: policy },
            exceptions,
          })
          const ability = defineAbilityForAgent(ctx)
          for (const action of actions) {
            expect(ability.can(action, subject('Project', { id: 'p1' }))).toBe(
              decideAgentAction(ctx, action, 'p1') === 'allow',
            )
          }
        }
      }
    }
  })
})
