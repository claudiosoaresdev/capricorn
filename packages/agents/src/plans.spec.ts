import { describe, expect, it } from 'vitest'

import {
  AGENT_TOOLS,
  buildTaskPrompt,
  DOCUMENT_TASK_TITLE,
  FICHA_DIR,
  MAX_PLAN_TASKS,
  MAX_REWORKS,
  MAX_SUBTASKS,
  MAX_TASK_ATTEMPTS,
  NO_GIT_MESSAGE,
  PLAN_BRANCH_PREFIX,
  PLAN_SLUG_PATTERN,
  PLAN_STATUSES,
  planCommitMessage,
  planProposalSchema,
  planWorktreePath,
  slugForPlan,
  subtaskAssignmentSchema,
  TASK_KINDS,
  TASK_ROLE_TOOLS,
  TASK_RUN_ROLES,
  TASK_STATUSES,
  taskOutcomeSchema,
  type TaskPromptInput,
  VERIFY_TASK_TITLE,
} from './plans.ts'

const task = (n: number, dependsOn: number[] = []) => ({
  n,
  title: `Tarefa ${n}`,
  acceptance: 'Os testes passam',
  squadId: 's1',
  dependsOn,
})

const proposal = (tasks: ReturnType<typeof task>[]) => ({
  title: 'Central de ajuda',
  summary: 'Uma central com busca',
  estimateUsd: 3.5,
  estimateMinutes: 40,
  tasks,
})

describe('constants', () => {
  it('match the plan contract', () => {
    expect(PLAN_STATUSES).toEqual([
      'awaiting_start',
      'running',
      'paused',
      'no_credit',
      'failed',
      'completed',
      'cancelled',
      'replaced',
    ])
    expect(TASK_KINDS).toEqual(['work', 'verify', 'document', 'subtask'])
    expect(TASK_STATUSES).toEqual([
      'pending',
      'waiting_leader',
      'waiting_reviewer',
      'distributing',
      'working',
      'reviewing',
      'paused_no_approval',
      'paused_no_credit',
      'failed',
      'done',
      'cancelled',
    ])
    expect(TASK_RUN_ROLES).toEqual([
      'distribute',
      'work',
      'review',
      'verify',
      'document',
      'reply',
    ])
    expect(AGENT_TOOLS).toEqual([
      'feed_post',
      'assign_subtasks',
      'complete_task',
      'propose_plan',
    ])
    expect(MAX_TASK_ATTEMPTS).toBe(2)
    expect(MAX_REWORKS).toBe(2)
    expect(MAX_SUBTASKS).toBe(8)
    expect(MAX_PLAN_TASKS).toBe(12)
    expect(VERIFY_TASK_TITLE).toBe('Verificar os critérios')
    expect(DOCUMENT_TASK_TITLE).toBe('Documentar')
    expect(PLAN_BRANCH_PREFIX).toBe('capricorn/plan-')
    expect(FICHA_DIR).toBe('docs/funcionalidades')
    expect(NO_GIT_MESSAGE).toBe(
      'O projeto não usa git: planos precisam de git.',
    )
  })

  it('gives each run role its tools (document has no feed_post)', () => {
    expect(TASK_ROLE_TOOLS).toEqual({
      distribute: ['assign_subtasks', 'feed_post'],
      work: ['feed_post'],
      review: ['complete_task', 'feed_post'],
      verify: ['complete_task', 'feed_post'],
      document: ['complete_task'],
      reply: [],
    })
    expect(TASK_ROLE_TOOLS.document).not.toContain('feed_post')
  })

  it('reply has no tools: the answer is the final text of the run', () => {
    expect(TASK_ROLE_TOOLS.reply).toEqual([])
  })

  it('the worktree path and the commit message of a plan', () => {
    expect(planWorktreePath('p1', 'central-de-ajuda')).toBe(
      '~/.capricorn/worktrees/p1/central-de-ajuda',
    )
    expect(planCommitMessage('Central de ajuda', 2, 'Tela de busca')).toBe(
      'Central de ajuda: tarefa 2 · Tela de busca',
    )
  })
})

describe('planProposalSchema', () => {
  it('accepts tasks numbered in order with earlier dependencies', () => {
    expect(
      planProposalSchema.safeParse(
        proposal([task(1), task(2, [1]), task(3, [1, 2])]),
      ).success,
    ).toBe(true)
  })

  it('rejects dependsOn >= n', () => {
    expect(
      planProposalSchema.safeParse(proposal([task(1), task(2, [2])])).success,
    ).toBe(false)
    expect(
      planProposalSchema.safeParse(proposal([task(1, [2]), task(2)])).success,
    ).toBe(false)
  })

  it('rejects a repeated dependency', () => {
    expect(
      planProposalSchema.safeParse(
        proposal([task(1), task(2), task(3, [1, 1])]),
      ).success,
    ).toBe(false)
  })

  it('rejects n out of order', () => {
    expect(
      planProposalSchema.safeParse(proposal([task(2), task(1)])).success,
    ).toBe(false)
    expect(
      planProposalSchema.safeParse(proposal([task(1), task(3)])).success,
    ).toBe(false)
  })

  it('rejects 13 tasks and an empty plan', () => {
    const thirteen = Array.from({ length: MAX_PLAN_TASKS + 1 }, (_, i) =>
      task(i + 1),
    )
    expect(planProposalSchema.safeParse(proposal(thirteen)).success).toBe(false)
    expect(
      planProposalSchema.safeParse(proposal(thirteen.slice(0, 12))).success,
    ).toBe(true)
    expect(planProposalSchema.safeParse(proposal([])).success).toBe(false)
  })

  it('rejects a negative estimate, fractional minutes and a long title', () => {
    const base = proposal([task(1)])
    expect(
      planProposalSchema.safeParse({ ...base, estimateUsd: -1 }).success,
    ).toBe(false)
    expect(
      planProposalSchema.safeParse({ ...base, estimateMinutes: 1.5 }).success,
    ).toBe(false)
    expect(
      planProposalSchema.safeParse({ ...base, title: 'x'.repeat(121) }).success,
    ).toBe(false)
  })
})

describe('subtaskAssignmentSchema and taskOutcomeSchema', () => {
  it('validate subtasks and outcomes', () => {
    expect(
      subtaskAssignmentSchema.safeParse({
        title: 'Tela',
        detail: 'Faça a tela',
        assigneeId: 'a1',
      }).success,
    ).toBe(true)
    expect(
      subtaskAssignmentSchema.safeParse({
        title: 'x'.repeat(201),
        detail: '',
        assigneeId: 'a1',
      }).success,
    ).toBe(false)
    expect(
      subtaskAssignmentSchema.safeParse({
        title: 'Tela',
        detail: 'x'.repeat(4001),
        assigneeId: 'a1',
      }).success,
    ).toBe(false)
    expect(
      subtaskAssignmentSchema.safeParse({
        title: 'Tela',
        detail: '',
        assigneeId: '',
      }).success,
    ).toBe(false)
    expect(
      subtaskAssignmentSchema.safeParse({
        title: '',
        detail: 'Faça a tela',
        assigneeId: 'a1',
      }).success,
    ).toBe(false)
    expect(taskOutcomeSchema.options).toEqual(['done', 'rework'])
    expect(taskOutcomeSchema.safeParse('maybe').success).toBe(false)
  })
})

describe('slugForPlan', () => {
  it('lowercases, strips accents and symbols', () => {
    expect(slugForPlan('Ação!', [])).toBe('acao')
    expect(slugForPlan('Configurações à vista', [])).toBe(
      'configuracoes-a-vista',
    )
    expect(PLAN_SLUG_PATTERN.test(slugForPlan('Ação  ---  Já', []))).toBe(true)
    expect(slugForPlan('  Central de  Ajuda / v2 ', [])).toBe(
      'central-de-ajuda-v2',
    )
  })

  it('falls back to plano when nothing is left', () => {
    expect(slugForPlan('!!!', [])).toBe('plano')
    expect(slugForPlan('!!!', ['plano'])).toBe('plano-2')
  })

  it('adds -2, -3… when taken', () => {
    expect(slugForPlan('Central de ajuda', ['central-de-ajuda'])).toBe(
      'central-de-ajuda-2',
    )
    expect(
      slugForPlan('Central de ajuda', [
        'central-de-ajuda',
        'central-de-ajuda-2',
      ]),
    ).toBe('central-de-ajuda-3')
  })

  it('keeps at most 60 characters, also with the suffix', () => {
    const long = 'a'.repeat(59) + ' b ' + 'c'.repeat(10)
    expect(slugForPlan(long, [])).toBe('a'.repeat(59))
    expect(slugForPlan(long, ['a'.repeat(59)])).toBe('a'.repeat(58) + '-2')
    expect(slugForPlan('x'.repeat(80), [])).toHaveLength(60)
  })
})

const promptInput = (
  overrides: Partial<TaskPromptInput> = {},
): TaskPromptInput => ({
  role: 'work',
  plan: { title: 'Central de ajuda', summary: 'Uma central com busca' },
  task: { n: 2, title: 'Busca', acceptance: 'A busca acha artigos por título' },
  subtask: null,
  squad: null,
  reports: [],
  note: null,
  thread: [],
  fichaPath: null,
  resumed: false,
  ...overrides,
})

describe('buildTaskPrompt', () => {
  it('distribute: leader paragraph, squad with ids and ranks, the acceptance', () => {
    const text = buildTaskPrompt(
      promptInput({
        role: 'distribute',
        squad: {
          name: 'Produto',
          members: [
            {
              agentId: 'a-vex',
              name: 'Vex',
              roleTitle: 'Dev front',
              rank: 'specialist',
            },
          ],
        },
      }),
    )
    expect(text).toContain('Você é o líder')
    expect(text).toContain(
      'divida em até 8 subtarefas e chame assign_subtasks uma vez',
    )
    expect(text).toContain('Squad com só você: atribua tudo a você.')
    expect(text).toContain('Plano: Central de ajuda')
    expect(text).toContain('Uma central com busca')
    expect(text).toContain('Tarefa 2: Busca')
    expect(text).toContain('Aceite: A busca acha artigos por título')
    expect(text).toContain('Squad Produto:')
    expect(text).toContain('- a-vex: Vex, Dev front (Especialista)')
    expect(text).not.toContain('Orientação:')
    expect(text).not.toContain('expirou sem decisão')
  })

  it('work: subtask detail, guidance and the resumed warning', () => {
    const text = buildTaskPrompt(
      promptInput({
        subtask: { title: 'Campo de busca', detail: 'Use o componente Input' },
        note: 'Use o índice que já existe',
        resumed: true,
      }),
    )
    expect(text).toContain(
      'Faça a subtarefa na pasta atual (a worktree do plano). Termine com um relato curto ao líder: o que fez, arquivos e testes.',
    )
    expect(text).toContain('Subtarefa: Campo de busca')
    expect(text).toContain('Use o componente Input')
    expect(text).toContain('Orientação: Use o índice que já existe')
    expect(text).toContain(
      'O pedido anterior expirou sem decisão. Peça de novo o que precisar.',
    )
    expect(text).toContain('Aceite: A busca acha artigos por título')
  })

  it('review: reports of the squad', () => {
    const text = buildTaskPrompt(
      promptInput({
        role: 'review',
        reports: [{ by: 'Vex', title: 'Campo de busca', text: 'Fiz o campo.' }],
      }),
    )
    expect(text).toContain(
      'Leia os relatos e confira o aceite. Chame complete_task com done, ou rework com o que falta.',
    )
    expect(text).toContain('Relatos:')
    expect(text).toContain('Vex · Campo de busca:\nFiz o campo.')
  })

  it('verify: never did any part, tests count as evidence', () => {
    const text = buildTaskPrompt(promptInput({ role: 'verify' }))
    expect(text).toContain('Você não fez nenhuma parte deste plano.')
    expect(text).toContain(
      'Se o critério for um teste automatizado, rode o teste: verde basta como evidência.',
    )
    expect(text).toContain('Chame complete_task.')
  })

  it('document: the ficha path and the final summary', () => {
    const text = buildTaskPrompt(
      promptInput({
        role: 'document',
        fichaPath: 'docs/funcionalidades/central-de-ajuda.md',
      }),
    )
    expect(text).toContain(
      'Escreva ou atualize docs/funcionalidades/central-de-ajuda.md com: título, o que faz, como usar, critérios de aceite e onde está no código.',
    )
    expect(text).toContain('Depois chame complete_task(done).')
    expect(text).toContain('resumo do plano em até 3 linhas, citando a ficha')
  })

  it('document without a path points to the ficha folder', () => {
    const text = buildTaskPrompt(promptInput({ role: 'document' }))
    expect(text).toContain('Escreva ou atualize docs/funcionalidades com:')
  })

  it('reply: the thread', () => {
    const text = buildTaskPrompt(
      promptInput({
        role: 'reply',
        thread: [
          { by: 'Ana', text: '@Vex como ficou?' },
          { by: 'Vex', text: 'Quase pronto.' },
        ],
      }),
    )
    expect(text).toContain('Responda na thread em até 5 linhas.')
    expect(text).toContain('Thread:\nAna: @Vex como ficou?\nVex: Quase pronto.')
  })
})
