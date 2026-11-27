import { beforeEach, describe, expect, it } from 'vitest'

import { RecordingAuditLog } from '@capricorn/auth/testing'
import { NameTakenError, SquadNameTakenError } from '@capricorn/database'

import {
  APPROVAL_CREATED_AT,
  hirePayload,
  seedApprovalWorld,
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

async function setup(payload: HireApprovalPayload = hirePayload()) {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  await seedApprovalWorld(repos, payload)
  now = AFTER_WINDOW
  ids = 0
  useCase = new ProcessDueApprovals({
    ...repos,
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
})
