import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  type CloudCommand,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
  type RunnerEvent,
} from '@capricorn/agents'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { RunHub } from '../services/run-hub.js'
import {
  type RecordableRunnerEvent,
  RecordRunnerEvent,
} from './record-runner-event.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let published: RunnerEvent[]
let useCase: RecordRunnerEvent
let audit: RecordingAuditLog
let sent: { runnerId: string; command: CloudCommand }[]

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  audit = new RecordingAuditLog()
  const hub = new RunHub()
  published = []
  sent = []
  hub.subscribe('run-1', (event) => published.push(event))
  vi.spyOn(hub, 'send').mockImplementation((runnerId, command) => {
    sent.push({ runnerId, command })
    return true
  })
  let ids = 0
  useCase = new RecordRunnerEvent({
    ...repos,
    hub,
    audit,
    random: () => 0,
    clock: { now: () => NOW },
    ids: { next: () => `cmd-${++ids}` },
  })
  await repos.projectRunners.upsertMany('runner-1', [
    { projectId: 'p1', path: '/code/p1' },
  ])
  await repos.runs.create({
    id: 'run-1',
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: 'chat-1',
  })
  await repos.chatMessages.create({
    id: 'msg-person',
    chatId: 'chat-1',
    role: 'person',
    text: 'oi',
    status: 'queued',
    runId: 'run-1',
  })
})

const started = (id = 'ev-start', runId = 'run-1'): RecordableRunnerEvent => ({
  id,
  type: 'run.started',
  payload: { type: 'run.started', runId, seq: 0 },
})

const delta = (id: string, seq: number): RecordableRunnerEvent => ({
  id,
  type: 'run.delta',
  payload: { type: 'run.delta', runId: 'run-1', seq, text: 'pen' },
})

type Finished = Extract<RecordableRunnerEvent, { type: 'run.finished' }>

const finished = (
  id = 'ev-end',
  overrides: Partial<Finished['payload']> = {},
): RecordableRunnerEvent => ({
  id,
  type: 'run.finished',
  payload: {
    type: 'run.finished',
    runId: 'run-1',
    seq: 5,
    status: 'completed',
    text: 'Pronto: o site usa Next.',
    sessionId: 'claude-1',
    costUsd: 0.25,
    inputTokens: 100,
    outputTokens: 40,
    ...overrides,
  },
})

const agentMessages = () =>
  repos.data.messages.filter((m) => m.role === 'agent')
const personMessage = () =>
  repos.data.messages.find((m) => m.id === 'msg-person')

describe('RecordRunnerEvent', () => {
  it('run.started põe a execução em andamento e a mensagem da pessoa como entregue', async () => {
    expect(await useCase.execute('runner-1', started())).toBe('applied')

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect(personMessage()?.status).toBe('delivered')
    expect(published).toEqual([started()])
    expect(repos.data.runEvents.get('ev-start')).toMatchObject({
      runId: 'run-1',
      seq: 0,
      type: 'run.started',
      payload: started().payload,
    })
  })

  it('run.delta é gravado e publicado sem mudar a execução', async () => {
    await useCase.execute('runner-1', started())

    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe('applied')

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect(published).toHaveLength(2)
  })

  it('run.started com id novo numa execução em andamento recomeça os eventos (runner reiniciou)', async () => {
    await useCase.execute('runner-1', started())
    await useCase.execute('runner-1', delta('ev-1', 1))
    await useCase.execute('runner-1', delta('ev-2', 2))

    expect(await useCase.execute('runner-1', started('ev-start-2'))).toBe(
      'applied',
    )

    expect((await repos.runs.findById('run-1'))?.status).toBe('running')
    expect([...repos.data.runEvents.keys()]).toEqual(['ev-start-2'])
    expect(published.at(-1)).toEqual(started('ev-start-2'))
    // depois do recomeço os seqs voltam a contar do zero sem colidir
    expect(await useCase.execute('runner-1', delta('ev-1b', 1))).toBe('applied')
    expect(
      (await repos.runEvents.listAfter('run-1', -1)).map((e) => e.id),
    ).toEqual(['ev-start-2', 'ev-1b'])
  })

  it('run.started repetido com o mesmo id não recomeça os eventos', async () => {
    await useCase.execute('runner-1', started())
    await useCase.execute('runner-1', delta('ev-1', 1))

    expect(await useCase.execute('runner-1', started())).toBe('duplicate')

    expect(repos.data.runEvents.size).toBe(2)
  })

  it('duplicate event id is acked but not applied twice', async () => {
    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe('applied')
    expect(await useCase.execute('runner-1', delta('ev-1', 1))).toBe(
      'duplicate',
    )

    expect(published).toHaveLength(1)
    expect(repos.data.runEvents.size).toBe(1)
  })

  it('run.finished creates exactly one agent message', async () => {
    await useCase.execute('runner-1', started())

    const outcomes = await Promise.all([
      useCase.execute('runner-1', finished('ev-end')),
      useCase.execute('runner-1', finished('ev-end')),
      // o mesmo fim reenviado com outro id (runner reiniciou e rodou de novo)
      useCase.execute('runner-1', finished('ev-end-2')),
    ])

    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(1)
    // o fim que perdeu não fica gravado nem é publicado
    expect(repos.data.runEvents.has('ev-end-2')).toBe(false)
    expect(published.filter((e) => e.type === 'run.finished')).toHaveLength(1)
    expect(agentMessages()).toEqual([
      expect.objectContaining({
        chatId: 'chat-1',
        role: 'agent',
        text: 'Pronto: o site usa Next.',
        status: 'done',
        runId: 'run-1',
      }),
    ])
    expect(personMessage()?.status).toBe('done')
    expect(await repos.runs.findById('run-1')).toMatchObject({
      status: 'completed',
      error: null,
      sessionId: 'claude-1',
      costUsd: 0.25,
      inputTokens: 100,
      outputTokens: 40,
      finishedAt: NOW,
    })
  })

  it.each([
    [
      'ao criar a mensagem do agente',
      () =>
        vi
          .spyOn(repos.chatMessages, 'create')
          .mockRejectedValueOnce(new Error('banco caiu')),
    ],
    [
      'ao terminar a execução',
      () =>
        vi
          .spyOn(repos.runs, 'transition')
          .mockRejectedValueOnce(new Error('banco caiu')),
    ],
  ])(
    'falha %s desfaz tudo e o reenvio do runner termina a execução',
    async (_case, breakWrite) => {
      await useCase.execute('runner-1', started())
      breakWrite()

      await expect(useCase.execute('runner-1', finished())).rejects.toThrow(
        'banco caiu',
      )
      expect(repos.data.runEvents.has('ev-end')).toBe(false)
      expect((await repos.runs.findById('run-1'))?.status).toBe('running')
      expect(agentMessages()).toHaveLength(0)

      expect(await useCase.execute('runner-1', finished())).toBe('applied')
      expect(agentMessages()).toHaveLength(1)
      expect(personMessage()?.status).toBe('done')
      expect((await repos.runs.findById('run-1'))?.status).toBe('completed')
    },
  )

  it('run.finished com falha: mensagem do agente com o erro, as duas failed', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', {
        status: 'failed',
        text: '',
        error: 'Faça login no Claude Code pelo terminal',
        sessionId: undefined,
      }),
    )

    expect(agentMessages()).toEqual([
      expect.objectContaining({
        text: 'Faça login no Claude Code pelo terminal',
        status: 'failed',
      }),
    ])
    expect(personMessage()?.status).toBe('failed')
    expect(await repos.runs.findById('run-1')).toMatchObject({
      status: 'failed',
      error: 'Faça login no Claude Code pelo terminal',
      sessionId: null,
    })
  })

  it('run.finished cancelado sem texto avisa o cancelamento', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', { status: 'cancelled', text: '' }),
    )

    expect(agentMessages()[0]).toMatchObject({
      text: 'Execução cancelada.',
      status: 'failed',
    })
    expect((await repos.runs.findById('run-1'))?.status).toBe('cancelled')
  })

  it('run.finished falho sem texto nem erro fica com texto vazio', async () => {
    await useCase.execute(
      'runner-1',
      finished('ev-end', { status: 'failed', text: '' }),
    )

    expect(agentMessages()[0]).toMatchObject({ text: '', status: 'failed' })
  })

  it('run.finished of a run without chat only finishes the run (no chat message)', async () => {
    await repos.runs.create({
      id: 'run-task',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: null,
      taskId: 'task-1',
      taskRole: 'work',
    })

    const outcome = await useCase.execute('runner-1', {
      ...finished('ev-task-end'),
      payload: { ...finished().payload, runId: 'run-task' },
    } as RecordableRunnerEvent)

    expect(outcome).toBe('applied')
    expect(repos.data.runs.get('run-task')).toMatchObject({
      status: 'completed',
      sessionId: 'claude-1',
      costUsd: 0.25,
    })
    expect(agentMessages()).toEqual([])
  })

  it('plan and feed events are acked and ignored until plans are recorded', async () => {
    const events: RecordableRunnerEvent[] = [
      {
        id: 'ev-post',
        type: 'feed.post',
        payload: {
          type: 'feed.post',
          runId: 'run-1',
          agentId: 'agent-1',
          kind: 'message',
          text: 'Oi',
          targetSquadId: null,
        },
      },
      {
        id: 'ev-subtasks',
        type: 'task.subtasks',
        payload: {
          type: 'task.subtasks',
          runId: 'run-1',
          taskId: 't1',
          subtasks: [{ title: 'Tela', detail: '', assigneeId: 'agent-1' }],
        },
      },
      {
        id: 'ev-complete',
        type: 'task.complete',
        payload: {
          type: 'task.complete',
          runId: 'run-1',
          taskId: 't1',
          outcome: 'done',
          note: '',
        },
      },
      {
        id: 'ev-plan',
        type: 'plan.proposed',
        payload: {
          type: 'plan.proposed',
          runId: 'run-1',
          agentId: 'agent-1',
          plan: {
            title: 'Plano',
            summary: '',
            estimateUsd: 1,
            estimateMinutes: 10,
            tasks: [
              {
                n: 1,
                title: 'Tela',
                acceptance: 'Abre',
                squadId: 's1',
                dependsOn: [],
              },
            ],
          },
        },
      },
    ]
    for (const event of events) {
      expect(await useCase.execute('runner-1', event)).toBe('ignored')
    }
    expect(repos.data.runEvents.size).toBe(0)
    expect(published).toHaveLength(0)
  })

  it('eventos de execução já terminada são ignorados (sem segunda mensagem)', async () => {
    await useCase.execute('runner-1', finished())

    expect(await useCase.execute('runner-1', started('ev-novo'))).toBe(
      'ignored',
    )
    expect(
      await useCase.execute('runner-1', finished('ev-novo-fim', { seq: 9 })),
    ).toBe('ignored')

    expect(agentMessages()).toHaveLength(1)
    expect((await repos.runs.findById('run-1'))?.status).toBe('completed')
    expect(repos.data.runEvents.has('ev-novo')).toBe(false)
    expect(published).toHaveLength(1)
  })

  it('execução de projeto atendido por outro runner é ignorada', async () => {
    expect(await useCase.execute('runner-2', started())).toBe('ignored')

    expect((await repos.runs.findById('run-1'))?.status).toBe('queued')
    expect(repos.data.runEvents.size).toBe(0)
    expect(published).toHaveLength(0)
  })

  it('execução desconhecida é ignorada', async () => {
    expect(
      await useCase.execute('runner-1', started('ev-x', 'run-sumiu')),
    ).toBe('ignored')
    expect(repos.data.runEvents.size).toBe(0)
  })

  describe('agent.profile', () => {
    const PROFILE = { company: ['Vende café'], people: ['Ana'], work: [] }
    const OLD = { company: ['Antigo'], people: [], work: [] }
    const OLD_AT = new Date('2026-11-20T00:00:00Z')

    const profileEvent = (
      overrides: Partial<
        Extract<RecordableRunnerEvent, { type: 'agent.profile' }>['payload']
      > = {},
      id = 'ev-profile',
    ): RecordableRunnerEvent => ({
      id,
      type: 'agent.profile',
      payload: {
        type: 'agent.profile',
        runId: 'run-1',
        agentId: 'agent-1',
        profile: PROFILE,
        ...overrides,
      },
    })

    const agent = () => repos.data.agents.get('agent-1')!
    const untouched = async () => {
      expect(agent()).toMatchObject({
        memoryProfile: OLD,
        memoryProfileUpdatedAt: OLD_AT,
      })
      expect((await repos.runs.findById('run-1'))?.status).toBe('queued')
      expect(published).toEqual([])
    }

    beforeEach(() => {
      repos.data.agents.set('agent-1', {
        id: 'agent-1',
        companyId: 'acme',
        name: 'Iara',
        memoryProfile: OLD,
        memoryProfileUpdatedAt: OLD_AT,
      })
      repos.data.agents.set('agent-2', {
        id: 'agent-2',
        companyId: 'acme',
        name: 'Lia',
      })
    })

    it('valid agent.profile updates memoryProfile and updatedAt', async () => {
      expect(await useCase.execute('runner-1', profileEvent())).toBe('applied')

      expect(agent()).toMatchObject({
        memoryProfile: PROFILE,
        memoryProfileUpdatedAt: NOW,
      })
      // não mexe na execução nem vai para quem acompanha o chat
      expect((await repos.runs.findById('run-1'))?.status).toBe('queued')
      expect(published).toEqual([])
      expect(await repos.runEvents.listAfter('run-1', -1)).toEqual([])
    })

    it('the last profile of the run wins', async () => {
      const last = { company: [], people: [], work: ['Posta às terças'] }
      await useCase.execute('runner-1', profileEvent())
      await useCase.execute(
        'runner-1',
        profileEvent({ profile: last }, 'ev-profile-2'),
      )

      expect(agent().memoryProfile).toEqual(last)
    })

    it('repeated agent.profile envelope id is applied once', async () => {
      const later = new Date('2026-11-28T00:00:00Z')
      await useCase.execute('runner-1', profileEvent())
      await useCase.execute(
        'runner-1',
        profileEvent({ profile: OLD }, 'ev-profile-2'),
      )
      useCase = new RecordRunnerEvent({
        ...repos,
        hub: new RunHub(),
        audit,
        random: () => 0,
        clock: { now: () => later },
        ids: { next: () => 'cmd-later' },
      })

      // reenvio do primeiro (o ack se perdeu): não volta o perfil para trás
      expect(await useCase.execute('runner-1', profileEvent())).toBe(
        'duplicate',
      )

      expect(agent()).toMatchObject({
        memoryProfile: OLD,
        memoryProfileUpdatedAt: NOW,
      })
    })

    it('a restarted run keeps the agent.profile dedupe rows (seq -1)', async () => {
      await useCase.execute('runner-1', started())
      await useCase.execute('runner-1', profileEvent())
      await useCase.execute('runner-1', delta('ev-1', 1))

      await useCase.execute('runner-1', started('ev-start-2'))

      expect([...repos.data.runEvents.keys()].sort()).toEqual([
        'ev-profile',
        'ev-start-2',
      ])
      // reenvio do perfil depois do recomeço continua repetido
      expect(
        await useCase.execute('runner-1', profileEvent({ profile: OLD })),
      ).toBe('duplicate')
      expect(agent().memoryProfile).toEqual(PROFILE)
    })

    it('applies to a run that already ended (failed or cancelled)', async () => {
      await repos.runs.transition('run-1', ['queued'], { status: 'failed' })

      expect(await useCase.execute('runner-1', profileEvent())).toBe('applied')

      expect(agent().memoryProfile).toEqual(PROFILE)
      expect((await repos.runs.findById('run-1'))?.status).toBe('failed')
    })

    it('agent.profile from another runner is ignored and acked', async () => {
      expect(await useCase.execute('runner-2', profileEvent())).toBe('ignored')

      await untouched()
    })

    it('agent.profile with agentId different from run is ignored', async () => {
      expect(
        await useCase.execute('runner-1', profileEvent({ agentId: 'agent-2' })),
      ).toBe('ignored')

      await untouched()
      expect(repos.data.agents.get('agent-2')?.memoryProfile).toBeUndefined()
    })

    it('agent.profile of an unknown run is ignored', async () => {
      expect(
        await useCase.execute('runner-1', profileEvent({ runId: 'nada' })),
      ).toBe('ignored')

      await untouched()
    })

    it('agent.profile with 25 items is ignored', async () => {
      const big = {
        company: Array.from({ length: 25 }, (_, i) => `fato ${i}`),
        people: [],
        work: [],
      }

      expect(
        await useCase.execute('runner-1', profileEvent({ profile: big })),
      ).toBe('ignored')

      await untouched()
    })

    it('agent.profile with an empty or too long item is ignored', async () => {
      for (const item of ['   ', 'x'.repeat(201)]) {
        expect(
          await useCase.execute(
            'runner-1',
            profileEvent({
              profile: { company: [], people: [item], work: [] },
            }),
          ),
        ).toBe('ignored')
      }

      await untouched()
    })

    it('a failure while saving the profile lets the resend apply it', async () => {
      vi.spyOn(repos.agents, 'updateMemoryProfile').mockRejectedValueOnce(
        new Error('banco caiu'),
      )

      await expect(useCase.execute('runner-1', profileEvent())).rejects.toThrow(
        'banco caiu',
      )
      expect(await useCase.execute('runner-1', profileEvent())).toBe('applied')

      expect(agent().memoryProfile).toEqual(PROFILE)
    })
  })

  describe('approval.requested', () => {
    const hireRequested = (
      request: Record<string, unknown> = {},
      overrides: { runId?: string; agentId?: string } = {},
      id = 'ev-hire',
    ): RecordableRunnerEvent => ({
      id,
      type: 'approval.requested',
      payload: {
        type: 'approval.requested',
        runId: 'run-1',
        agentId: 'agent-1',
        kind: 'hire',
        request: {
          roleId: 'marketing.copywriter',
          squad: { id: 'squad-mkt' },
          reason: 'Falta redator',
          ...request,
        },
        ...overrides,
      },
    })

    const plus = (date: Date, ms: number) => new Date(date.getTime() + ms)
    const approvals = () => [...repos.data.approvals.values()]

    beforeEach(async () => {
      await repos.projects.create({ id: 'p1', companyId: 'acme', name: 'Site' })
      seedSquad(repos, {
        id: 'squad-mkt',
        name: 'Lançamentos',
        sector: 'marketing',
      })
      seedSquad(repos, { id: 'squad-tech', name: 'Core', sector: 'technology' })
      seedSquad(repos, {
        id: 'squad-beta',
        name: 'Da Beta',
        sector: 'marketing',
        companyId: 'beta',
      })
      seedAgent(repos, {
        id: 'agent-1',
        name: 'Capri',
        rank: 'legend',
        roleId: 'board.director',
        sector: 'board',
      })
      seedAgent(repos, { id: 'agent-2', name: 'Iara', rank: 'specialist' })
      await repos.runs.create({
        id: 'run-2',
        companyId: 'acme',
        projectId: 'p1',
        agentId: 'agent-2',
        chatId: 'chat-2',
      })
      await repos.projectRunners.upsertMany('runner-2', [
        { projectId: 'p2', path: '/code/p2' },
      ])
      await repos.runs.create({
        id: 'run-p2',
        companyId: 'acme',
        projectId: 'p2',
        agentId: 'agent-1',
        chatId: 'chat-3',
      })
    })

    it('approval.requested da Capri vira pedido pendente com candidato sorteado', async () => {
      expect(await useCase.execute('runner-1', hireRequested())).toBe('applied')

      const [request] = await repos.approvals.listForCompany('acme', {
        projectIds: null,
        decidedSince: NOW,
      })
      expect(request).toMatchObject({
        companyId: 'acme',
        projectId: 'p1',
        type: 'hire',
        status: 'pending',
        optional: true,
        requestedByAgentId: 'agent-1',
        runId: 'run-1',
        createdAt: NOW,
        expiresAt: plus(NOW, 86_400_000),
      })
      const payload = request!.payload as {
        candidate: { name: string; modelId: string }
      }
      expect(payload).toMatchObject({
        proposal: {
          roleId: 'marketing.copywriter',
          squad: { id: 'squad-mkt' },
          reason: 'Falta redator',
        },
        role: { id: 'marketing.copywriter', sector: 'marketing' },
        squadName: 'Lançamentos',
      })
      expect(payload.candidate.name).not.toBe('')
      expect(payload.candidate.name).not.toBe('Capri')
      expect(payload.candidate.modelId).toBe('haiku-5.5')
      // não mexe na execução nem vai para quem acompanha o chat
      expect(published).toEqual([])
      expect(repos.data.runEvents.get('ev-hire')).toMatchObject({ seq: -1 })
      expect(audit.events).toContainEqual(
        expect.objectContaining({
          companyId: 'acme',
          actorType: 'agent',
          actorId: 'agent-1',
          action: 'approval.requested',
          subjectType: 'ApprovalRequest',
          subjectId: request!.id,
          outcome: 'success',
        }),
      )
    })

    it('squad novo com nome livre vira o squadName do pedido', async () => {
      expect(
        await useCase.execute(
          'runner-1',
          hireRequested({ squad: { newName: '  Growth   Hackers ' } }),
        ),
      ).toBe('applied')

      expect(approvals()[0]!.payload).toMatchObject({
        squadName: 'Growth Hackers',
      })
    })

    it('função própria da empresa também vale', async () => {
      await repos.agentRoles.create({
        id: 'role-own',
        companyId: 'acme',
        sector: 'marketing',
        title: 'Caçador de leads',
        summary: 'Acha clientes.',
        responsibilities: ['Lista leads'],
        tools: [],
        starterSkills: [],
        canLeadSquad: false,
        createdByUserId: 'user-ana',
        createdAt: NOW,
      })

      expect(
        await useCase.execute(
          'runner-1',
          hireRequested({ roleId: 'role-own' }),
        ),
      ).toBe('applied')
      expect(approvals()[0]!.payload).toMatchObject({
        role: {
          id: 'role-own',
          title: 'Caçador de leads',
          sector: 'marketing',
        },
      })
    })

    it('o mesmo evento reenviado não cria outro pedido', async () => {
      await useCase.execute('runner-1', hireRequested())

      expect(await useCase.execute('runner-1', hireRequested())).toBe(
        'duplicate',
      )
      expect(approvals()).toHaveLength(1)
    })

    it('uma falha ao gravar o pedido deixa o reenvio aplicar', async () => {
      vi.spyOn(repos.approvals, 'create').mockRejectedValueOnce(
        new Error('banco caiu'),
      )

      await expect(
        useCase.execute('runner-1', hireRequested()),
      ).rejects.toThrow('banco caiu')
      expect(await useCase.execute('runner-1', hireRequested())).toBe('applied')
      expect(approvals()).toHaveLength(1)
    })

    it.each([
      ['agente sem a ação hire', {}, { runId: 'run-2', agentId: 'agent-2' }],
      ['função que não existe', { roleId: 'nope' }, {}],
      ['função não contratável (Diretoria)', { roleId: 'board.director' }, {}],
      ['squad de outro setor', { squad: { id: 'squad-tech' } }, {}],
      ['squad de outra empresa', { squad: { id: 'squad-beta' } }, {}],
      ['squad novo com nome em uso', { squad: { newName: 'Core' } }, {}],
      ['pedido fora do schema', { reason: '' }, {}],
      ['execução de projeto de outro runner', {}, { runId: 'run-p2' }],
      ['execução de outro agente', {}, { agentId: 'agent-2' }],
      ['execução desconhecida', {}, { runId: 'nada' }],
    ])('ignora: %s', async (_, request, overrides) => {
      expect(
        await useCase.execute('runner-1', hireRequested(request, overrides)),
      ).toBe('ignored')
      expect(approvals()).toEqual([])
      expect(audit.events).toEqual([])
    })

    it('agente que sumiu é ignorado', async () => {
      repos.data.agents.delete('agent-1')

      expect(await useCase.execute('runner-1', hireRequested())).toBe('ignored')
    })

    describe('permission', () => {
      const REQUEST_KEY = '6f1c2a4e-8d3b-4c5a-9e7f-1a2b3c4d5e6f'

      beforeEach(async () => {
        await repos.runs.transition('run-2', ['queued'], { status: 'running' })
      })

      /** A Iara (Especialista, `run-2` em `p1`) quer dar push: acima do rank, pede a Sua vez. */
      const permissionRequested = (
        request: Partial<PermissionRequest> = {},
        overrides: { runId?: string; agentId?: string } = {},
        id = 'ev-perm',
      ): RecordableRunnerEvent => ({
        id,
        type: 'approval.requested',
        payload: {
          type: 'approval.requested',
          runId: 'run-2',
          agentId: 'agent-2',
          kind: 'permission',
          request: {
            requestKey: REQUEST_KEY,
            action: 'PUSH',
            toolName: 'Bash',
            command: 'git push origin main',
            path: null,
            ...request,
          },
          ...overrides,
        },
      })

      it('ação em ask vira pedido pendente, obrigatório, com o pedido e a execução', async () => {
        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'applied',
        )

        const [request] = approvals()
        expect(request).toEqual({
          id: expect.any(String),
          companyId: 'acme',
          projectId: 'p1',
          type: 'permission',
          status: 'pending',
          requestedByAgentId: 'agent-2',
          runId: 'run-2',
          payload: {
            requestKey: REQUEST_KEY,
            action: 'PUSH',
            toolName: 'Bash',
            command: 'git push origin main',
            path: null,
            runId: 'run-2',
          },
          optional: false,
          createdAt: NOW,
          expiresAt: plus(NOW, 86_400_000),
          decidedByUserId: null,
          decidedAt: null,
          undoUntil: null,
          rejectReason: null,
          executedAt: null,
          failureReason: null,
          resultAgentId: null,
        })
        expect(published).toEqual([])
        expect(audit.events).toEqual([
          {
            companyId: 'acme',
            actorType: 'agent',
            actorId: 'agent-2',
            action: 'approval.requested',
            subjectType: 'ApprovalRequest',
            subjectId: request!.id,
            outcome: 'success',
            metadata: { type: 'permission', action: 'PUSH', runId: 'run-2' },
          },
        ])
      })

      it('o mesmo pedido (mesmo requestKey) em outro envelope é repetido', async () => {
        await useCase.execute('runner-1', permissionRequested())

        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested({}, {}, 'ev-perm-again'),
          ),
        ).toBe('duplicate')
        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'duplicate',
        )
        expect(approvals()).toHaveLength(1)
        expect(audit.events).toHaveLength(1)
      })

      const grantPush = () =>
        repos.permissionExceptions.create({
          agentId: 'agent-2',
          projectId: 'p1',
          action: 'PUSH',
          grantedById: 'user-ana',
          grantedAtRank: 'SPECIALIST',
        })

      /** O `approval.resolved` sem pedido que a política de agora manda ao runner. */
      const byPolicy = (
        id: string,
        decision: 'allow' | 'deny',
        requestKey = REQUEST_KEY,
      ): CloudCommand => ({
        id,
        type: 'approval.resolved',
        payload: {
          type: 'approval.resolved',
          approvalId: null,
          runId: 'run-2',
          requestKey,
          decision,
          message: decision === 'deny' ? PERMISSION_DENIED_MESSAGE : null,
        },
      })

      const pendingCommands = async () =>
        (await repos.cloudCommands.listPending('runner-1')).map(
          ({ id, type, payload }) => ({ id, type, payload }),
        )

      it('ação liberada por exceção ativa não abre pedido: responde allow ao runner na hora', async () => {
        await grantPush()

        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'applied',
        )

        expect(approvals()).toEqual([])
        expect(await pendingCommands()).toEqual([byPolicy('cmd-1', 'allow')])
        expect(sent).toEqual([
          { runnerId: 'runner-1', command: byPolicy('cmd-1', 'allow') },
        ])
        expect(audit.events).toEqual([])
      })

      it('ação que já é allow (Especialista edita) responde allow', async () => {
        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested({ action: 'EDIT' }),
          ),
        ).toBe('applied')

        expect(approvals()).toEqual([])
        expect(sent.map((s) => s.command)).toEqual([byPolicy('cmd-1', 'allow')])
      })

      it('ação em — no projeto não abre pedido: responde deny com a mensagem de sem permissão', async () => {
        repos.data.rankRestrictions.set('p1', [
          {
            rank: 'SPECIALIST',
            allowedActions: ['READ', 'EDIT', 'RUN_COMMAND'],
            deniedActions: ['PUSH'],
            approvalActions: [],
          },
        ])

        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'applied',
        )

        expect(approvals()).toEqual([])
        expect(await pendingCommands()).toEqual([byPolicy('cmd-1', 'deny')])
        expect(sent.map((s) => s.command)).toEqual([byPolicy('cmd-1', 'deny')])
      })

      it('o reenvio de um pedido já decidido pela política é repetido: uma resposta só', async () => {
        await grantPush()
        await useCase.execute('runner-1', permissionRequested())

        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested({}, {}, 'ev-perm-again'),
          ),
        ).toBe('duplicate')
        expect(await pendingCommands()).toHaveLength(1)
        expect(sent).toHaveLength(1)
      })

      it('segundo pedido na mesma execução depois do Sempre para é liberado na hora', async () => {
        // o primeiro abre a Sua vez; aprovado com "Sempre para", vira exceção
        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'applied',
        )
        await grantPush()
        const SECOND_KEY = '7a2d3b5f-9e4c-4d6b-8f80-2b3c4d5e6f70'

        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested(
              { requestKey: SECOND_KEY },
              {},
              'ev-perm-second',
            ),
          ),
        ).toBe('applied')

        expect(approvals()).toHaveLength(1)
        expect(sent.map((s) => s.command)).toEqual([
          byPolicy('cmd-1', 'allow', SECOND_KEY),
        ])
      })

      it('uma falha ao pôr a resposta na fila não manda nada e deixa o reenvio aplicar', async () => {
        await grantPush()
        vi.spyOn(repos.cloudCommands, 'enqueue').mockRejectedValueOnce(
          new Error('banco caiu'),
        )

        await expect(
          useCase.execute('runner-1', permissionRequested()),
        ).rejects.toThrow('banco caiu')
        expect(sent).toEqual([])
        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'applied',
        )
        expect(sent).toHaveLength(1)
      })

      it.each([
        ['execução de projeto de outro runner', {}, { runId: 'run-p2' }],
        ['execução de outro agente', {}, { agentId: 'agent-1' }],
        ['execução desconhecida', {}, { runId: 'nada' }],
      ] as const)('ignora: %s', async (_, request, overrides) => {
        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested(request, overrides),
          ),
        ).toBe('ignored')
        expect(approvals()).toEqual([])
        expect(audit.events).toEqual([])
        expect(sent).toEqual([])
      })

      it.each(['queued', 'failed', 'cancelled', 'completed'] as const)(
        'execução %s (não está esperando) é ignorada',
        async (status) => {
          await repos.runs.update('run-2', { status })
          await grantPush()

          expect(await useCase.execute('runner-1', permissionRequested())).toBe(
            'ignored',
          )
          expect(approvals()).toEqual([])
          expect(sent).toEqual([])
        },
      )

      it('o mesmo requestKey em outra execução é outro pedido', async () => {
        await repos.runs.create({
          id: 'run-3',
          companyId: 'acme',
          projectId: 'p1',
          agentId: 'agent-2',
          chatId: 'chat-2',
        })
        await repos.runs.transition('run-3', ['queued'], { status: 'running' })
        await useCase.execute('runner-1', permissionRequested())

        expect(
          await useCase.execute(
            'runner-1',
            permissionRequested({}, { runId: 'run-3' }, 'ev-perm-3'),
          ),
        ).toBe('applied')
        expect(approvals()).toHaveLength(2)
      })

      it('agente que sumiu é ignorado', async () => {
        repos.data.agents.delete('agent-2')

        expect(await useCase.execute('runner-1', permissionRequested())).toBe(
          'ignored',
        )
      })
    })
  })

  it('ack do runner confirma só os comandos dele', async () => {
    const enqueue = (id: string, runnerId: string) =>
      repos.cloudCommands.enqueue({
        id,
        runnerId,
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'run-1' },
      })
    await enqueue('c1', 'runner-1')
    await enqueue('c2', 'runner-2')
    const ack = (id: string): RecordableRunnerEvent => ({
      id: `ack-${id}`,
      type: 'ack',
      payload: { type: 'ack', id },
    })

    expect(await useCase.execute('runner-1', ack('c1'))).toBe('applied')
    await useCase.execute('runner-1', ack('c2'))

    expect(await repos.cloudCommands.listPending('runner-1')).toEqual([])
    expect(await repos.cloudCommands.listPending('runner-2')).toHaveLength(1)
    expect(repos.data.commands.get('c1')?.ackedAt).toEqual(NOW)
  })
})

describe('runner.reply', () => {
  const seedRequest = (
    id: string,
    kind: 'pick' | 'inspect' | 'link',
    payload: Record<string, string> = {},
    expiresAt = new Date(NOW.getTime() + 30_000),
  ) =>
    repos.runnerRequests.create({
      id,
      runnerId: 'runner-1',
      userId: 'user-ana',
      companyId: 'acme',
      kind,
      payload,
      createdAt: NOW,
      expiresAt,
    })

  const okReply = (
    requestId: string,
    data: unknown,
    id = `reply-${requestId}`,
  ): RecordableRunnerEvent => ({
    id,
    type: 'runner.reply',
    payload: { type: 'runner.reply', requestId, ok: true, data },
  })

  const failedReply = (
    requestId: string,
    code: string,
    message: string,
  ): RecordableRunnerEvent => ({
    id: `reply-${requestId}`,
    type: 'runner.reply',
    payload: { type: 'runner.reply', requestId, ok: false, code, message },
  })

  const inspection = {
    path: '/code/site',
    name: 'site',
    readable: true,
    git: { branch: 'main', remote: null, changed: 0 },
    stack: ['Next.js'],
    monorepo: null,
    commands: ['dev'],
    rules: ['AGENTS.md'],
    featureDocs: false,
    secrets: ['.env'],
    existingProjectId: null,
  }

  const request = (id: string) => repos.data.runnerRequests.get(id)

  it('pick respondido: o pedido termina done com o caminho', async () => {
    await seedRequest('req-1', 'pick')

    expect(
      await useCase.execute('runner-1', okReply('req-1', { path: '/code/x' })),
    ).toBe('applied')

    expect(request('req-1')).toMatchObject({
      status: 'done',
      result: { path: '/code/x' },
      completedAt: NOW,
    })
  })

  it('pick fechado sem escolher: done com path null', async () => {
    await seedRequest('req-1', 'pick')

    await useCase.execute('runner-1', okReply('req-1', { path: null }))

    expect(request('req-1')).toMatchObject({
      status: 'done',
      result: { path: null },
    })
  })

  it('inspect válido guarda o que o runner leu', async () => {
    await seedRequest('req-1', 'inspect', { path: '/code/site' })

    await useCase.execute('runner-1', okReply('req-1', inspection))

    expect(request('req-1')).toMatchObject({
      status: 'done',
      result: inspection,
    })
  })

  it('inspect com data fora do schema: failed/invalid_reply', async () => {
    await seedRequest('req-1', 'inspect', { path: '/code/site' })

    expect(
      await useCase.execute(
        'runner-1',
        okReply('req-1', { ...inspection, readable: 'sim' }),
      ),
    ).toBe('applied')

    expect(request('req-1')).toMatchObject({
      status: 'failed',
      result: null,
      errorCode: 'invalid_reply',
      errorMessage: 'O runner respondeu num formato inesperado.',
    })
  })

  it('resposta com erro do runner guarda o código e a mensagem dele', async () => {
    await seedRequest('req-1', 'inspect', { path: '/code/site' })

    await useCase.execute(
      'runner-1',
      failedReply('req-1', 'FS_PERMISSION', 'Sem acesso à pasta.'),
    )

    expect(request('req-1')).toMatchObject({
      status: 'failed',
      errorCode: 'FS_PERMISSION',
      errorMessage: 'Sem acesso à pasta.',
    })
  })

  it('link com ok: false apaga a ligação do projeto (fica sem computador)', async () => {
    await seedRequest('req-1', 'link', {
      projectId: 'p1',
      companyId: 'acme',
      path: '/code/p1',
    })

    expect(
      await useCase.execute(
        'runner-1',
        failedReply('req-1', 'link_failed', 'Não deu para gravar.'),
      ),
    ).toBe('applied')

    expect(request('req-1')?.status).toBe('failed')
    expect(await repos.projectRunners.findByProject('p1')).toBeNull()
  })

  it('link com ok: true mantém a ligação', async () => {
    await seedRequest('req-1', 'link', {
      projectId: 'p1',
      companyId: 'acme',
      path: '/code/p1',
    })

    await useCase.execute('runner-1', okReply('req-1', {}))

    expect(request('req-1')).toMatchObject({ status: 'done', result: {} })
    expect(await repos.projectRunners.findByProject('p1')).not.toBeNull()
  })

  it('resposta de outro runner é ignorada e o pedido continua pending', async () => {
    await seedRequest('req-1', 'pick')

    expect(
      await useCase.execute('runner-2', okReply('req-1', { path: '/etc' })),
    ).toBe('ignored')

    expect(request('req-1')).toMatchObject({ status: 'pending', result: null })
  })

  it('pedido desconhecido é ignorado', async () => {
    expect(
      await useCase.execute('runner-1', okReply('req-9', { path: '/x' })),
    ).toBe('ignored')
  })

  it('pedido vencido é ignorado (continua pending, a leitura mostra expired)', async () => {
    await seedRequest('req-1', 'pick', {}, NOW)

    expect(
      await useCase.execute('runner-1', okReply('req-1', { path: '/x' })),
    ).toBe('ignored')

    expect(request('req-1')?.status).toBe('pending')
  })

  it('runner.reply repetido (mesmo envelope) → duplicate, sem mudar o resultado', async () => {
    await seedRequest('req-1', 'pick')
    await useCase.execute('runner-1', okReply('req-1', { path: '/code/x' }))

    expect(
      await useCase.execute('runner-1', okReply('req-1', { path: '/code/x' })),
    ).toBe('duplicate')
    expect(request('req-1')?.result).toEqual({ path: '/code/x' })
  })

  it('duas respostas ao mesmo tempo: só a primeira vale', async () => {
    await seedRequest('req-1', 'pick')

    const outcomes = await Promise.all([
      useCase.execute('runner-1', okReply('req-1', { path: '/a' }, 'r-a')),
      useCase.execute('runner-1', okReply('req-1', { path: '/b' }, 'r-b')),
    ])

    expect(outcomes).toEqual(['applied', 'duplicate'])
    expect(request('req-1')?.result).toEqual({ path: '/a' })
  })
})
