import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CloudCommand } from '@capricorn/agents'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import { NameTakenError, SquadNameTakenError } from '@capricorn/database'

import {
  APPROVAL_CREATED_AT,
  hirePayload,
  PERMISSION_REQUEST_KEY,
  permissionPayload,
  seedApprovalWorld,
  seedPermissionApproval,
} from '../../testing/approval-world.js'
import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import type { HireApprovalPayload } from '../services/hire-candidate.js'
import { ProcessDueApprovals } from './process-due-approvals.use-case.js'

const plus = (at: Date, ms: number) => new Date(at.getTime() + ms)
const DECIDED_AT = plus(APPROVAL_CREATED_AT, 3_600_000)
const AFTER_WINDOW = plus(DECIDED_AT, 30_000)

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let now: Date
let ids: number
let useCase: ProcessDueApprovals
/** O que o hub entregou na hora a cada runner. */
let sent: { runnerId: string; command: CloudCommand }[]

async function setup(payload: HireApprovalPayload = hirePayload()) {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedApprovalWorld(repos, payload)
  now = AFTER_WINDOW
  ids = 0
  sent = []
  useCase = new ProcessDueApprovals({
    ...repos,
    hub: {
      send: (runnerId, command) => {
        sent.push({ runnerId, command })
        return true
      },
    },
    audit,
    clock: { now: () => now },
    ids: { next: () => `agent-new-${++ids}` },
    random: () => 0,
  })
}

beforeEach(async () => {
  await setup()
})

/** Ana aprova `a1` em `DECIDED_AT`; a janela de desfazer fecha 30 s depois. */
const approve = (id = 'a1') =>
  repos.approvals.transition(id, ['pending'], {
    status: 'approved',
    decidedByUserId: 'u-ana',
    decidedAt: DECIDED_AT,
    undoUntil: plus(DECIDED_AT, 30_000),
  })

const agentOf = async (approvalId: string) => {
  const approval = await repos.approvals.findById(approvalId)
  return repos.data.agents.get(approval!.resultAgentId!)!
}

describe('ProcessDueApprovals', () => {
  it('executa a contratação depois da janela: agente Recruta, sem hiredByUserId, no squad do pedido', async () => {
    await approve()

    expect(await useCase.execute()).toEqual({
      expired: 0,
      executed: 1,
      failed: 0,
    })

    const payload = hirePayload()
    expect(await repos.approvals.findById('a1')).toMatchObject({
      status: 'executed',
      executedAt: AFTER_WINDOW,
      resultAgentId: 'agent-new-1',
      failureReason: null,
    })
    expect(repos.data.agents.get('agent-new-1')).toEqual({
      id: 'agent-new-1',
      companyId: 'acme',
      name: 'Kim',
      rank: 'recruit',
      iconFace: 4,
      iconScheme: 'b',
      sector: 'marketing',
      roleId: payload.role.id,
      personality: payload.candidate.personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId: 'squad-mkt',
      hiredAt: AFTER_WINDOW,
      hiredByUserId: null,
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'system',
        action: 'agent.hired',
        subjectType: 'Agent',
        subjectId: 'agent-new-1',
        outcome: 'success',
        metadata: {
          approvalId: 'a1',
          approvedBy: 'u-ana',
          roleId: payload.role.id,
          squadId: 'squad-mkt',
        },
      },
    ])
  })

  it('squad novo do pedido nasce junto com o agente', async () => {
    await setup(
      hirePayload({
        proposal: {
          roleId: 'marketing.copywriter',
          squad: { newName: '  Growth   Hackers ' },
          reason: 'Falta redator',
        },
        squadName: 'Growth Hackers',
      }),
    )
    await approve()

    expect(await useCase.execute()).toMatchObject({ executed: 1 })

    const squad = [...repos.data.squads.values()].find(
      (s) => s.name === 'Growth Hackers',
    )
    expect(squad).toBeDefined()
    expect((await agentOf('a1')).squadId).toBe(squad!.id)
  })

  it('nome sorteado já usado na execução: sorteia outro e contrata', async () => {
    await approve()
    seedAgent(repos, { id: 'agent-kim', name: 'kim' })

    expect(await useCase.execute()).toMatchObject({ executed: 1, failed: 0 })
    const agent = await agentOf('a1')
    expect(agent.name).not.toBe('Kim')
    expect(agent.iconFace).toBe(4)
  })

  it('nome tomado na hora de gravar (corrida): sorteia outro e contrata', async () => {
    await approve()
    const hire = repos.agents.hire
    let calls = 0
    repos.agents.hire = async (input) => {
      calls++
      if (calls === 1) throw new NameTakenError()
      return hire(input)
    }

    expect(await useCase.execute()).toMatchObject({ executed: 1 })
    expect(calls).toBe(2)
    expect((await agentOf('a1')).name).not.toBe('Kim')
  })

  it('sem nome livre depois de várias tentativas → failed', async () => {
    await approve()
    repos.agents.hire = async () => {
      throw new NameTakenError()
    }

    expect(await useCase.execute()).toMatchObject({ executed: 0, failed: 1 })
    expect(await repos.approvals.findById('a1')).toMatchObject({
      status: 'failed',
      failureReason: 'Não achei um nome livre para o novo agente.',
      resultAgentId: null,
    })
  })

  it('aprovado ainda na janela não executa; executado não executa de novo', async () => {
    await approve()
    now = plus(DECIDED_AT, 29_999)

    expect(await useCase.execute()).toEqual({
      expired: 0,
      executed: 0,
      failed: 0,
    })
    expect((await repos.approvals.findById('a1'))?.status).toBe('approved')

    now = AFTER_WINDOW
    const [first, second] = await Promise.all([
      useCase.execute(),
      useCase.execute(),
    ])
    expect(first.executed + second.executed).toBe(1)
    expect(await useCase.execute()).toMatchObject({ executed: 0 })
    expect(
      [...repos.data.agents.values()].filter((a) => a.name === 'Kim'),
    ).toHaveLength(1)
  })

  it('função apagada → failed com motivo', async () => {
    await setup(
      hirePayload({
        role: {
          id: 'role-own',
          title: 'Caçador de leads',
          sector: 'marketing',
        },
      }),
    )
    await repos.agentRoles.create({
      id: 'role-own',
      companyId: 'acme',
      sector: 'marketing',
      title: 'Caçador de leads',
      summary: 'Acha clientes.',
      responsibilities: [],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u-ana',
      createdAt: APPROVAL_CREATED_AT,
    })
    await approve()
    repos.data.agentRoles.delete('role-own')

    expect(await useCase.execute()).toEqual({
      expired: 0,
      executed: 0,
      failed: 1,
    })
    expect(await repos.approvals.findById('a1')).toMatchObject({
      status: 'failed',
      failureReason: 'A função deste pedido não existe mais.',
      resultAgentId: null,
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'system',
        action: 'approval.failed',
        subjectType: 'ApprovalRequest',
        subjectId: 'a1',
        outcome: 'success',
        metadata: {
          type: 'hire',
          projectId: 'p1',
          reason: 'A função deste pedido não existe mais.',
        },
      },
    ])
  })

  it('squad apagado → failed com motivo', async () => {
    await approve()
    repos.data.squads.delete('squad-mkt')

    expect(await useCase.execute()).toMatchObject({ failed: 1 })
    expect((await repos.approvals.findById('a1'))?.failureReason).toBe(
      'O squad deste pedido não existe mais.',
    )
  })

  const growthPayload = (name = 'Kim') =>
    hirePayload({
      proposal: {
        roleId: 'marketing.copywriter',
        squad: { newName: 'Growth Hackers' },
        reason: 'Falta redator',
      },
      candidate: { ...hirePayload().candidate, name },
      squadName: 'Growth Hackers',
    })

  it('dois pedidos aprovados para o mesmo squad novo: os dois entram nele', async () => {
    await setup(growthPayload())
    await repos.approvals.create({
      id: 'a2',
      companyId: 'acme',
      projectId: 'p1',
      type: 'hire',
      requestedByAgentId: 'agent-1',
      payload: growthPayload('Lia'),
      createdAt: APPROVAL_CREATED_AT,
      expiresAt: plus(APPROVAL_CREATED_AT, 86_400_000),
    })
    await approve('a1')
    await approve('a2')

    expect(await useCase.execute()).toEqual({
      expired: 0,
      executed: 2,
      failed: 0,
    })
    const squads = [...repos.data.squads.values()].filter(
      (s) => s.name === 'Growth Hackers',
    )
    expect(squads).toHaveLength(1)
    expect((await agentOf('a1')).squadId).toBe(squads[0]!.id)
    expect((await agentOf('a2')).squadId).toBe(squads[0]!.id)
    expect((await agentOf('a2')).name).toBe('Lia')
  })

  it('squad novo criado por outro entre a leitura e a gravação: entra nele', async () => {
    await setup(growthPayload())
    await approve()
    const hire = repos.agents.hire
    repos.agents.hire = async () => {
      repos.agents.hire = hire
      seedSquad(repos, {
        id: 'squad-growth',
        name: 'Growth Hackers',
        sector: 'marketing',
      })
      throw new SquadNameTakenError()
    }

    expect(await useCase.execute()).toMatchObject({ executed: 1, failed: 0 })
    expect((await agentOf('a1')).squadId).toBe('squad-growth')
  })

  it('banco recusa o nome do squad novo sem ele aparecer na árvore → failed', async () => {
    await setup(growthPayload())
    await approve()
    repos.agents.hire = async () => {
      throw new SquadNameTakenError()
    }

    expect(await useCase.execute()).toMatchObject({ failed: 1 })
    expect((await repos.approvals.findById('a1'))?.failureReason).toBe(
      'Já existe um squad chamado Growth Hackers.',
    )
  })

  it('nome do squad novo é de um squad de outro setor → failed com motivo', async () => {
    await setup(
      hirePayload({
        proposal: {
          roleId: 'marketing.copywriter',
          squad: { newName: ' Vendas ' },
          reason: 'Falta redator',
        },
      }),
    )
    seedSquad(repos, { id: 'squad-fin', name: 'Vendas', sector: 'finance' })
    await approve()

    expect(await useCase.execute()).toMatchObject({ failed: 1 })
    expect((await repos.approvals.findById('a1'))?.failureReason).toBe(
      'Já existe um squad chamado Vendas.',
    )
  })

  it('nome do squad novo igual a um squad do próprio setor: contrata nele', async () => {
    await setup(
      hirePayload({
        proposal: {
          roleId: 'marketing.copywriter',
          squad: { newName: 'Lançamentos' },
          reason: 'Falta redator',
        },
      }),
    )
    await approve()

    expect(await useCase.execute()).toMatchObject({ executed: 1 })
    expect((await agentOf('a1')).squadId).toBe('squad-mkt')
  })

  it('erro inesperado ao contratar → failed com motivo genérico, auditado e relançado', async () => {
    await approve()
    const boom = new TypeError('banco caiu')
    repos.agents.hire = async () => {
      throw boom
    }

    await expect(useCase.execute()).rejects.toBe(boom)
    expect(await repos.approvals.findById('a1')).toMatchObject({
      status: 'failed',
      failureReason: 'Algo deu errado ao contratar. Peça de novo.',
    })
    expect(audit.events).toEqual([
      expect.objectContaining({
        action: 'approval.failed',
        metadata: {
          type: 'hire',
          projectId: 'p1',
          reason: 'Algo deu errado ao contratar. Peça de novo.',
          error: 'TypeError: banco caiu',
        },
      }),
    ])
  })

  it('vários erros inesperados: a rodada termina todos e relança juntos', async () => {
    await repos.approvals.create({
      id: 'a2',
      companyId: 'acme',
      projectId: 'p1',
      type: 'hire',
      requestedByAgentId: 'agent-1',
      payload: hirePayload({
        candidate: { ...hirePayload().candidate, name: 'Lia' },
      }),
      createdAt: APPROVAL_CREATED_AT,
      expiresAt: plus(APPROVAL_CREATED_AT, 86_400_000),
    })
    await approve('a1')
    await approve('a2')
    repos.agents.hire = async () => {
      throw 'sem conexão'
    }

    const error = await useCase.execute().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AggregateError)
    expect((error as AggregateError).errors).toEqual([
      'sem conexão',
      'sem conexão',
    ])
    expect((await repos.approvals.findById('a2'))?.status).toBe('failed')
    expect(audit.events[1]).toMatchObject({
      metadata: { error: 'sem conexão' },
    })
  })

  it('pedido de outro tipo → failed (ainda não tem execução)', async () => {
    await repos.approvals.create({
      id: 'a-spend',
      companyId: 'acme',
      projectId: 'p1',
      type: 'spend',
      requestedByAgentId: 'agent-1',
      payload: { amountUsd: 10 },
      createdAt: APPROVAL_CREATED_AT,
      expiresAt: plus(APPROVAL_CREATED_AT, 86_400_000),
    })
    await approve('a-spend')

    expect(await useCase.execute()).toMatchObject({ failed: 1 })
    expect((await repos.approvals.findById('a-spend'))?.failureReason).toBe(
      'Este tipo de pedido ainda não é executado.',
    )
  })

  it('expira os pendentes vencidos (auditoria do sistema)', async () => {
    now = plus(APPROVAL_CREATED_AT, 86_400_000)

    expect(await useCase.execute()).toEqual({
      expired: 1,
      executed: 0,
      failed: 0,
    })
    expect((await repos.approvals.findById('a1'))?.status).toBe('expired')
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'system',
        action: 'approval.expired',
        subjectType: 'ApprovalRequest',
        subjectId: 'a1',
        outcome: 'success',
        metadata: { type: 'hire', projectId: 'p1' },
      },
    ])
  })

  it('pedido que mudou entre a lista e a transição fica de fora', async () => {
    now = plus(APPROVAL_CREATED_AT, 86_400_000)
    const listDue = repos.approvals.listDue
    repos.approvals.listDue = async (at) => {
      const due = await listDue(at)
      await approve()
      return due
    }

    expect(await useCase.execute()).toEqual({
      expired: 0,
      executed: 0,
      failed: 0,
    })
  })

  describe('pedido de permissão', () => {
    beforeEach(async () => {
      await seedPermissionApproval(repos)
    })

    /** Decide `a-perm` em `DECIDED_AT`, como o DecideApproval grava. */
    const decidePermission = (
      status: 'approved' | 'rejected',
      extra: { always?: boolean; rejectReason?: string | null } = {},
    ) =>
      repos.approvals.transition('a-perm', ['pending'], {
        status,
        decidedByUserId: 'u-ana',
        decidedAt: DECIDED_AT,
        undoUntil: plus(DECIDED_AT, 30_000),
        rejectReason: extra.rejectReason ?? null,
        ...(status === 'approved' && {
          payload: { ...permissionPayload(), always: extra.always ?? false },
        }),
      })

    const resolved = (decision: 'allow' | 'deny', message: string | null) => ({
      type: 'approval.resolved',
      payload: {
        type: 'approval.resolved',
        approvalId: 'a-perm',
        runId: 'run-perm',
        requestKey: PERMISSION_REQUEST_KEY,
        decision,
        message,
      },
    })

    const queued = () =>
      repos.cloudCommands
        .listPending('runner-1')
        .then((all) => all.filter((c) => c.type === 'approval.resolved'))

    it('aprovado + 30 s: executed e um approval.resolved allow (fila e na hora), sem exceção', async () => {
      await decidePermission('approved')

      expect(await useCase.execute()).toEqual({
        expired: 0,
        executed: 1,
        failed: 0,
      })

      expect(await repos.approvals.findById('a-perm')).toMatchObject({
        status: 'executed',
        executedAt: AFTER_WINDOW,
      })
      const [command] = await queued()
      expect(command).toMatchObject({
        runnerId: 'runner-1',
        createdAt: AFTER_WINDOW,
        ...resolved('allow', null),
      })
      expect(sent).toEqual([
        {
          runnerId: 'runner-1',
          command: { id: command!.id, ...resolved('allow', null) },
        },
      ])
      expect(repos.data.approvalNotifiedAt.get('a-perm')).toEqual(AFTER_WINDOW)
      expect(repos.data.permissionExceptions).toEqual([])
    })

    it('aprovado com Sempre para: grava a exceção no rank de hoje e audita', async () => {
      await decidePermission('approved', { always: true })

      await useCase.execute()

      expect(repos.data.permissionExceptions).toEqual([
        expect.objectContaining({
          agentId: 'agent-2',
          projectId: 'p1',
          action: 'PUSH',
          grantedById: 'u-ana',
          grantedAtRank: 'OPERATOR',
          createdAt: AFTER_WINDOW,
          revokedAt: null,
        }),
      ])
      const [exception] = repos.data.permissionExceptions
      expect(audit.events).toEqual([
        {
          companyId: 'acme',
          actorType: 'system',
          action: 'permission.exception_granted',
          subjectType: 'AgentPermissionException',
          subjectId: exception!.id,
          outcome: 'success',
          metadata: {
            approvalId: 'a-perm',
            agentId: 'agent-2',
            projectId: 'p1',
            action: 'PUSH',
            grantedBy: 'u-ana',
          },
        },
      ])
      expect(sent).toHaveLength(1)
    })

    it('Sempre para de agente que sumiu: libera sem gravar exceção', async () => {
      await decidePermission('approved', { always: true })
      repos.data.agents.delete('agent-2')

      await useCase.execute()

      expect(repos.data.permissionExceptions).toEqual([])
      expect(sent).toHaveLength(1)
    })

    it('desfeito dentro da janela: nada enviado e nenhuma exceção', async () => {
      await decidePermission('approved', { always: true })
      now = plus(DECIDED_AT, 29_000)
      await useCase.execute()
      // o Desfazer volta a pendente e desmarca o Sempre para
      await repos.approvals.transition('a-perm', ['approved'], {
        status: 'pending',
        decidedByUserId: null,
        decidedAt: null,
        undoUntil: null,
        payload: { ...permissionPayload(), always: false },
      })
      now = AFTER_WINDOW
      await useCase.execute()

      expect((await repos.approvals.findById('a-perm'))?.status).toBe('pending')
      expect(sent).toEqual([])
      expect(await queued()).toEqual([])
      expect(repos.data.permissionExceptions).toEqual([])
    })

    it('recusado + 30 s: deny com o motivo; dentro da janela, nada', async () => {
      await decidePermission('rejected', { rejectReason: 'Agora não' })
      now = plus(DECIDED_AT, 29_000)
      await useCase.execute()
      expect(sent).toEqual([])

      now = AFTER_WINDOW
      await useCase.execute()

      expect(sent.map((s) => s.command)).toEqual([
        expect.objectContaining(resolved('deny', 'Agora não')),
      ])
      expect((await repos.approvals.findById('a-perm'))?.status).toBe(
        'rejected',
      )
    })

    it('recusado sem motivo: deny "Pedido recusado."', async () => {
      await decidePermission('rejected')

      await useCase.execute()

      expect(sent.map((s) => s.command)).toEqual([
        expect.objectContaining(resolved('deny', 'Pedido recusado.')),
      ])
    })

    it('expirado: deny "O pedido expirou." (na rodada seguinte à que expira)', async () => {
      now = plus(APPROVAL_CREATED_AT, 86_400_000)
      await useCase.execute()
      await useCase.execute()

      expect(sent.map((s) => s.command)).toEqual([
        expect.objectContaining(resolved('deny', 'O pedido expirou.')),
      ])
    })

    it('expired permission of a chat run still sends deny', async () => {
      now = plus(APPROVAL_CREATED_AT, 86_400_000)
      await useCase.execute()
      await useCase.execute()

      expect(sent.map((s) => s.command.type)).toEqual(['approval.resolved'])
      expect(sent[0]!.command.payload).toMatchObject({ decision: 'deny' })
      expect(
        [...repos.data.commands.values()].some((c) => c.type === 'run.cancel'),
      ).toBe(false)
    })

    describe('de uma tarefa de plano', () => {
      let taskId: string

      beforeEach(async () => {
        const plan = await repos.plans.createDraft({
          companyId: 'acme',
          projectId: 'p1',
          chatId: 'chat-capri',
          proposedByRunId: 'run-capri',
          slug: 'central',
          title: 'Central',
          summary: '',
          estimateUsd: 1,
          estimateMinutes: 1,
          createdByUserId: 'u-ana',
          tasks: [{ n: 1, kind: 'work', title: 'FAQ', acceptance: 'ok' }],
        })
        taskId = [...repos.data.tasks.values()].find(
          (t) => t.planId === plan.id,
        )!.id
        Object.assign(repos.data.runs.get('run-perm')!, {
          chatId: null,
          taskId,
          taskRole: 'work',
        })
        Object.assign(repos.data.tasks.get(taskId)!, {
          status: 'working',
          currentRunId: 'run-perm',
        })
        now = plus(APPROVAL_CREATED_AT, 86_400_000)
        // só o pedido da tarefa vence nestes testes
        repos.data.approvals.delete('a1')
      })

      const cancels = () =>
        [...repos.data.commands.values()].filter((c) => c.type === 'run.cancel')

      it('expired permission of a task run cancels the run and pauses the task', async () => {
        expect(await useCase.execute()).toEqual({
          expired: 1,
          executed: 0,
          failed: 0,
        })
        await useCase.execute()

        expect((await repos.approvals.findById('a-perm'))?.status).toBe(
          'expired',
        )
        expect(repos.data.approvalNotifiedAt.get('a-perm')).toEqual(now)
        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBe('a-perm')
        const cancel = {
          type: 'run.cancel',
          payload: { type: 'run.cancel', runId: 'run-perm' },
        }
        expect(cancels()).toEqual([
          expect.objectContaining({ runnerId: 'runner-1', ...cancel }),
        ])
        // nenhum deny: o runner recebe só o cancelamento
        expect(sent).toEqual([
          { runnerId: 'runner-1', command: expect.objectContaining(cancel) },
        ])
        expect(audit.events).toEqual([
          {
            companyId: 'acme',
            actorType: 'system',
            action: 'approval.expired',
            subjectType: 'ApprovalRequest',
            subjectId: 'a-perm',
            outcome: 'success',
            metadata: { type: 'permission', projectId: 'p1', taskId },
          },
        ])
      })

      it('expired by a late decision: the next round pauses instead of deny', async () => {
        await repos.approvals.transition('a-perm', ['pending'], {
          status: 'expired',
        })

        await useCase.execute()

        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBe('a-perm')
        expect(sent.map((s) => s.command.type)).toEqual(['run.cancel'])
        expect(audit.events).toEqual([])
      })

      it('project without a computer: pauses without a command', async () => {
        await repos.projectRunners.deleteByProject('p1')

        await useCase.execute()

        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBe('a-perm')
        expect(cancels()).toEqual([])
        expect(sent).toEqual([])
      })

      it('another round expired it first: nothing', async () => {
        vi.spyOn(repos.approvals, 'transition').mockResolvedValueOnce(null)

        expect(await useCase.execute()).toMatchObject({ expired: 0 })
        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
        expect(cancels()).toEqual([])
      })

      it('notifying fails after the expiry: everything rolls back', async () => {
        vi.spyOn(repos.approvals, 'markRunnerNotified').mockResolvedValueOnce(
          false,
        )

        expect(await useCase.execute()).toMatchObject({ expired: 0 })
        expect((await repos.approvals.findById('a-perm'))?.status).toBe(
          'pending',
        )
        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
        expect(cancels()).toEqual([])
        expect(audit.events).toEqual([])
      })

      it('run that already ended completed: expires without pausing or cancelling', async () => {
        const findById = repos.runs.findById.bind(repos.runs)
        let reads = 0
        vi.spyOn(repos.runs, 'findById').mockImplementation(async (id) => {
          const run = await findById(id)
          // a primeira leitura vê a execução rodando; dentro da transação ela já concluiu
          return ++reads === 1 ? run : { ...run!, status: 'completed' }
        })

        expect(await useCase.execute()).toMatchObject({ expired: 1 })
        expect((await repos.approvals.findById('a-perm'))?.status).toBe(
          'expired',
        )
        expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(true)
        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
        expect(cancels()).toEqual([])
        expect(sent).toEqual([])
      })

      it('task no longer running its step (e.g. cancelled): not paused, the run is cancelled', async () => {
        repos.data.tasks.get(taskId)!.status = 'cancelled'

        await useCase.execute()

        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
        expect(cancels()).toHaveLength(1)
      })

      it('unexpected failure undoes the pause and is thrown', async () => {
        vi.spyOn(repos.cloudCommands, 'enqueue').mockRejectedValueOnce(
          new Error('fila caiu'),
        )

        await expect(useCase.execute()).rejects.toThrow('fila caiu')
        expect((await repos.approvals.findById('a-perm'))?.status).toBe(
          'pending',
        )
        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
      })

      it('another round already notified the late expiry: nothing', async () => {
        await repos.approvals.transition('a-perm', ['pending'], {
          status: 'expired',
        })
        vi.spyOn(repos.approvals, 'markRunnerNotified').mockResolvedValueOnce(
          false,
        )

        await useCase.execute()

        expect(repos.data.tasks.get(taskId)!.pausedApprovalId).toBeNull()
        expect(cancels()).toEqual([])
        expect(sent).toEqual([])
      })
    })

    it('rodada repetida não manda de novo', async () => {
      await decidePermission('approved')
      await useCase.execute()
      await useCase.execute()

      await setupRejected()
      await useCase.execute()
      await useCase.execute()

      expect(sent.map((s) => s.command.payload)).toEqual([
        expect.objectContaining({ approvalId: 'a-perm', decision: 'allow' }),
        expect.objectContaining({ approvalId: 'a-perm-2', decision: 'deny' }),
      ])
      expect(await queued()).toHaveLength(2)
    })

    /** Outro pedido da Iara (`a-perm-2`), recusado em `DECIDED_AT`. */
    async function setupRejected() {
      await repos.approvals.create({
        id: 'a-perm-2',
        companyId: 'acme',
        projectId: 'p1',
        type: 'permission',
        requestedByAgentId: 'agent-2',
        runId: 'run-perm',
        payload: permissionPayload({
          requestKey: '7a1c2a4e-8d3b-4c5a-9e7f-1a2b3c4d5e6f',
        }),
        optional: false,
        createdAt: APPROVAL_CREATED_AT,
        expiresAt: plus(APPROVAL_CREATED_AT, 86_400_000),
      })
      await repos.approvals.transition('a-perm-2', ['pending'], {
        status: 'rejected',
        decidedByUserId: 'u-ana',
        decidedAt: DECIDED_AT,
        undoUntil: plus(DECIDED_AT, 30_000),
      })
    }

    it('Sempre para com exceção ativa da mesma ação: não duplica', async () => {
      await repos.permissionExceptions.create({
        agentId: 'agent-2',
        projectId: 'p1',
        action: 'PUSH',
        grantedById: 'u-bruno',
        grantedAtRank: 'OPERATOR',
      })
      await repos.permissionExceptions.create({
        agentId: 'agent-2',
        projectId: 'p1',
        action: 'EDIT',
        grantedById: 'u-bruno',
        grantedAtRank: 'OPERATOR',
      })
      await decidePermission('approved', { always: true })

      await useCase.execute()

      expect(
        repos.data.permissionExceptions.filter((e) => e.action === 'PUSH'),
      ).toHaveLength(1)
      expect(audit.events).toEqual([])
      expect(sent).toHaveLength(1)
    })

    it('falha ao gravar a exceção desfaz a execução e o aviso (nada se perde)', async () => {
      await decidePermission('approved', { always: true })
      vi.spyOn(repos.permissionExceptions, 'create').mockRejectedValueOnce(
        new Error('banco caiu'),
      )

      await expect(useCase.execute()).rejects.toThrow('banco caiu')

      expect((await repos.approvals.findById('a-perm'))?.status).toBe(
        'approved',
      )
      expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(false)
      expect(await queued()).toEqual([])
      expect(sent).toEqual([])

      await useCase.execute()
      expect(repos.data.permissionExceptions).toHaveLength(1)
      expect(sent).toHaveLength(1)
    })

    it('Desfazer que venceu o varredor: a recusa desfeita não é avisada', async () => {
      await decidePermission('rejected')
      // o Desfazer voltou o pedido a pendente entre a lista e o aviso
      const listDue = repos.approvals.listDue
      repos.approvals.listDue = async (at) => {
        const due = await listDue(at)
        await repos.approvals.transition('a-perm', ['rejected'], {
          status: 'pending',
          decidedByUserId: null,
          decidedAt: null,
          undoUntil: null,
        })
        return due
      }

      await useCase.execute()

      expect(sent).toEqual([])
      expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(false)
    })

    it('desfeito entre a lista e a transição: não executa nem manda', async () => {
      const listDue = repos.approvals.listDue
      repos.approvals.listDue = async (at) => ({
        ...(await listDue(at)),
        toExecute: ['a-perm'],
      })

      expect(await useCase.execute()).toMatchObject({ executed: 0 })
      expect((await repos.approvals.findById('a-perm'))?.status).toBe('pending')
      expect(sent).toEqual([])
      expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(false)
    })

    it('outra rodada avisou entre a lista e a gravação: não manda de novo', async () => {
      await decidePermission('rejected')
      expect(
        await repos.approvals.markRunnerNotified('a-perm', AFTER_WINDOW),
      ).toBe(true)
      const listDue = repos.approvals.listDue
      repos.approvals.listDue = async (at) => ({
        ...(await listDue(at)),
        toNotify: ['a-perm', 'sumiu'],
      })

      await useCase.execute()

      expect(sent).toEqual([])
    })

    it.each(['failed', 'cancelled', 'completed'] as const)(
      'execução já %s: aprovar só registra (executed e exceção), nenhum comando',
      async (status) => {
        await repos.runs.transition('run-perm', ['running'], { status })
        await decidePermission('approved', { always: true })

        await useCase.execute()

        expect((await repos.approvals.findById('a-perm'))?.status).toBe(
          'executed',
        )
        expect(repos.data.permissionExceptions).toHaveLength(1)
        expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(true)
        expect(sent).toEqual([])
        expect(await queued()).toEqual([])
      },
    )

    it('execução que sumiu ou projeto sem computador: recusa só registra', async () => {
      await decidePermission('rejected')
      await repos.projectRunners.deleteByProject('p1')

      await useCase.execute()

      expect(repos.data.approvalNotifiedAt.has('a-perm')).toBe(true)
      expect(sent).toEqual([])

      await setupRejected()
      repos.data.runs.delete('run-perm')
      await useCase.execute()
      expect(repos.data.approvalNotifiedAt.has('a-perm-2')).toBe(true)
      expect(sent).toEqual([])
    })

    it('runner desligado: o comando fica na fila para quando ele voltar', async () => {
      await decidePermission('approved')
      const send = vi.fn(() => false)
      useCase = new ProcessDueApprovals({
        ...repos,
        hub: { send },
        audit,
        clock: { now: () => now },
        ids: { next: () => `id-${++ids}` },
        random: () => 0,
      })

      await useCase.execute()

      expect(send).toHaveBeenCalledOnce()
      expect(await queued()).toHaveLength(1)
    })
  })
})
