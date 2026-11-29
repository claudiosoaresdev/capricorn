import { beforeEach, describe, expect, it } from 'vitest'

import { findCatalogRole, type Personality } from '@capricorn/agents'
import { AuthError, type Membership } from '@capricorn/auth'
import { defineAbilityForPerson, type Role } from '@capricorn/authz'
import { agentIconFor } from '@capricorn/design-tokens'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import {
  pauseOnExpiredApproval,
  seedPlan,
  setTask,
  topTask,
} from '../../testing/plan-world.js'
import type { HireApprovalPayload } from '../services/hire-candidate.js'
import { ListApprovals } from './list-approvals.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')
const HOUR = 3_600_000
const ago = (ms: number) => new Date(NOW.getTime() - ms)

const personality: Personality = {
  tone: 'warm',
  pace: 'concise',
  stance: 'bold',
  reporting: 'bullets',
  blurb: 'Calorosa e rápida.',
}

const copywriter = findCatalogRole('marketing.copywriter')!

const payload: HireApprovalPayload = {
  proposal: {
    roleId: copywriter.id,
    squad: { id: 'squad-mkt' },
    reason: 'Falta redator',
  },
  candidate: {
    name: 'Kim',
    iconFace: 4,
    iconScheme: 'b',
    personality,
    reportSample: '• Oi',
    modelId: 'haiku-5.5',
  },
  role: { id: copywriter.id, title: copywriter.title, sector: 'marketing' },
  squadName: 'Lançamentos',
}

const memberships: Membership[] = [
  {
    id: 'm1',
    userId: 'u-ana',
    companyId: 'acme',
    role: 'owner',
    projectIds: [],
  },
  {
    id: 'm2',
    userId: 'u-bia',
    companyId: 'acme',
    role: 'admin',
    projectIds: [],
  },
  {
    id: 'm3',
    userId: 'u-caio',
    companyId: 'acme',
    role: 'member',
    projectIds: ['p1'],
  },
  {
    id: 'm4',
    userId: 'u-duda',
    companyId: 'acme',
    role: 'member',
    projectIds: ['p2'],
  },
  // vínculo sem usuário (apagado): fica de fora
  { id: 'm5', userId: 'u-x', companyId: 'acme', role: 'admin', projectIds: [] },
]
const names = new Map([
  ['u-ana', 'Ana'],
  ['u-bia', 'Bia'],
  ['u-caio', 'Caio'],
  ['u-duda', 'Duda'],
])

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let useCase: ListApprovals

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  await seedAgentWorld(repos)
  seedAgent(repos, {
    id: 'agent-1',
    name: 'Capri',
    rank: 'legend',
    roleId: 'board.director',
    iconFace: 9,
    iconScheme: 'a',
  })
  useCase = new ListApprovals({
    ...repos,
    memberships: {
      listByCompany: async (companyId) =>
        memberships.filter((m) => m.companyId === companyId),
    },
    users: {
      findById: async (id) => {
        const name = names.get(id)
        return name ? { name } : null
      },
    },
    clock: { now: () => NOW },
  })
})

const request = (
  id: string,
  projectId: string,
  createdAt: Date,
  agentId = 'agent-1',
) =>
  repos.approvals.create({
    id,
    companyId: 'acme',
    projectId,
    type: 'hire',
    requestedByAgentId: agentId,
    runId: 'run-1',
    payload,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + 24 * HOUR),
  })

const person = (role: Role, projectIds: string[] = []) => {
  const context = {
    kind: 'person' as const,
    userId: 'u-me',
    companyId: 'acme',
    role,
    projectIds,
  }
  return { person: context, ability: defineAbilityForPerson(context) }
}

const list = (role: Role, projectIds: string[] = [], projectId?: string) =>
  useCase.execute({ ...person(role, projectIds), companyId: 'acme', projectId })

describe('ListApprovals', () => {
  it('Dono vê os pedidos de todos os projetos, já no formato da tela', async () => {
    await request('a1', 'p1', ago(HOUR))
    await request('a2', 'p2', ago(2 * HOUR))

    const view = await list('owner')

    expect(view.pendingCount).toBe(2)
    expect(view.items.map((i) => i.id)).toEqual(['a1', 'a2'])
    expect(view.items[0]).toEqual({
      id: 'a1',
      type: 'hire',
      status: 'pending',
      optional: true,
      project: { id: 'p1', name: 'Site' },
      requestedBy: {
        agentId: 'agent-1',
        name: 'Capri',
        iconFace: 9,
        iconScheme: 'a',
        rank: 'legend',
        roleTitle: findCatalogRole('board.director')!.title,
      },
      hire: {
        name: 'Kim',
        iconFace: 4,
        iconScheme: 'b',
        roleTitle: copywriter.title,
        sector: 'marketing',
        squadName: 'Lançamentos',
        personality,
        reportSample: '• Oi',
        reason: 'Falta redator',
        modelId: 'haiku-5.5',
      },
      canAlways: false,
      createdAt: ago(HOUR).toISOString(),
      expiresAt: new Date(ago(HOUR).getTime() + 24 * HOUR).toISOString(),
      approvers: [
        { userId: 'u-ana', name: 'Ana', role: 'owner' },
        { userId: 'u-bia', name: 'Bia', role: 'admin' },
        { userId: 'u-caio', name: 'Caio', role: 'member' },
      ],
    })
  })

  it('lista quem pode aprovar: Dono, Admins e membros do projeto', async () => {
    await request('a2', 'p2', ago(HOUR))

    const [item] = (await list('admin')).items

    expect(item!.approvers).toEqual([
      { userId: 'u-ana', name: 'Ana', role: 'owner' },
      { userId: 'u-bia', name: 'Bia', role: 'admin' },
      { userId: 'u-duda', name: 'Duda', role: 'member' },
    ])
  })

  it('membro só vê pedidos dos projetos dele; outro projeto → 404', async () => {
    await request('a1', 'p1', ago(HOUR))
    await request('a2', 'p2', ago(HOUR))

    const view = await list('member', ['p1'])

    expect(view.items.map((i) => i.id)).toEqual(['a1'])
    expect(view.pendingCount).toBe(1)
    const attempt = list('member', ['p1'], 'p2')
    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'not_found' })
    expect((await list('member', ['p1'], 'p1')).items).toHaveLength(1)
  })

  it('Dono filtra por projeto; projeto de fora da empresa → 404', async () => {
    await request('a1', 'p1', ago(HOUR))
    await request('a2', 'p2', ago(HOUR))

    expect((await list('owner', [], 'p2')).items.map((i) => i.id)).toEqual([
      'a2',
    ])
    await expect(list('owner', [], 'p-beta')).rejects.toMatchObject({
      code: 'not_found',
    })
    await expect(list('admin', [], 'nada')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('mostra os decididos nas últimas 24 h, com quem decidiu e as datas', async () => {
    await request('a-new', 'p1', ago(2 * HOUR))
    await request('a-old', 'p1', ago(40 * HOUR))
    await request('a-pending', 'p1', ago(HOUR))
    repos.data.userNames.set('u-ana', 'Ana')
    await repos.approvals.transition('a-new', ['pending'], {
      status: 'rejected',
      decidedByUserId: 'u-ana',
      decidedAt: ago(HOUR),
      rejectReason: 'Agora não',
    })
    await repos.approvals.transition('a-old', ['pending'], {
      status: 'approved',
      decidedByUserId: 'u-ana',
      decidedAt: ago(30 * HOUR),
      undoUntil: ago(30 * HOUR - 30_000),
    })

    const view = await list('owner')

    expect(view.pendingCount).toBe(1)
    expect(view.items.map((i) => i.id)).toEqual(['a-pending', 'a-new'])
    expect(view.items[1]).toMatchObject({
      status: 'rejected',
      decidedBy: { userId: 'u-ana', name: 'Ana' },
      decidedAt: ago(HOUR).toISOString(),
      rejectReason: 'Agora não',
    })
    expect(view.items[1]).not.toHaveProperty('undoUntil')
    expect(view.items[1]).not.toHaveProperty('failureReason')
    expect(view.items[1]).not.toHaveProperty('hiredAgentId')
  })

  it('contratação executada traz o id do agente que entrou', async () => {
    await request('a-done', 'p1', ago(2 * HOUR))
    await repos.approvals.transition('a-done', ['pending'], {
      status: 'executed',
      decidedByUserId: 'u-ana',
      decidedAt: ago(HOUR),
      executedAt: ago(HOUR),
      resultAgentId: 'ag-iara',
    })

    const [done] = (await list('owner')).items

    expect(done).toMatchObject({ status: 'executed', hiredAgentId: 'ag-iara' })
  })

  it('aprovado com janela de desfazer e falho trazem undoUntil e failureReason', async () => {
    await request('a-ok', 'p1', ago(2 * HOUR))
    await request('a-fail', 'p1', ago(3 * HOUR))
    await repos.approvals.transition('a-ok', ['pending'], {
      status: 'approved',
      decidedByUserId: 'u-ana',
      decidedAt: ago(HOUR),
      undoUntil: NOW,
    })
    await repos.approvals.transition('a-fail', ['pending'], {
      status: 'failed',
      decidedByUserId: 'u-ana',
      decidedAt: ago(HOUR),
      failureReason: 'Nome em uso',
    })

    const [ok, failed] = (await list('owner')).items

    expect(ok).toMatchObject({ undoUntil: NOW.toISOString() })
    expect(failed).toMatchObject({ failureReason: 'Nome em uso' })
  })

  it('agente sem rosto gravado usa o rosto estável; sem função, "Agente"; função da empresa pelo título', async () => {
    await repos.agentRoles.create({
      id: 'role-own',
      companyId: 'acme',
      sector: 'finance',
      title: 'Caçador de leads',
      summary: 'Acha clientes.',
      responsibilities: ['Lista leads'],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u-ana',
      createdAt: NOW,
    })
    await repos.agentRoles.create({
      id: 'role-beta',
      companyId: 'beta',
      sector: 'finance',
      title: 'Da Beta',
      summary: 'Outra.',
      responsibilities: [],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u-ana',
      createdAt: NOW,
    })
    seedAgent(repos, { id: 'agent-own', name: 'Lia', roleId: 'role-own' })
    seedAgent(repos, {
      id: 'agent-beta-role',
      name: 'Rui',
      roleId: 'role-beta',
    })
    await request('a1', 'p1', ago(HOUR), 'agent-2')
    await request('a2', 'p1', ago(2 * HOUR), 'agent-own')
    await request('a3', 'p1', ago(3 * HOUR), 'agent-beta-role')

    const [plain, own, beta] = (await list('owner')).items

    const icon = agentIconFor('agent-2')
    expect(plain!.requestedBy).toEqual({
      agentId: 'agent-2',
      name: 'agent-2',
      iconFace: icon.face,
      iconScheme: icon.scheme,
      rank: 'recruit',
      roleTitle: 'Agente',
    })
    expect(own!.requestedBy.roleTitle).toBe('Caçador de leads')
    expect(beta!.requestedBy.roleTitle).toBe('Agente')
  })

  it('pedido de outro tipo vem sem o bloco hire', async () => {
    await repos.approvals.create({
      id: 'a-spend',
      companyId: 'acme',
      projectId: 'p1',
      type: 'spend',
      requestedByAgentId: 'agent-1',
      payload: { amountUsd: 10 },
      createdAt: ago(HOUR),
      expiresAt: NOW,
    })

    const [item] = (await list('owner')).items

    expect(item).not.toHaveProperty('hire')
    expect(item!.type).toBe('spend')
  })

  it('pedido de permissão traz a ação e o Sempre para; só Dono e Admin podem marcar', async () => {
    const permission = (id: string, always?: boolean) =>
      repos.approvals.create({
        id,
        companyId: 'acme',
        projectId: 'p1',
        type: 'permission',
        requestedByAgentId: 'agent-1',
        runId: 'run-1',
        payload: {
          requestKey: '6f1c2a4e-8d3b-4c5a-9e7f-1a2b3c4d5e6f',
          action: 'EDIT',
          toolName: 'Edit',
          command: null,
          path: 'src/app.ts',
          runId: 'run-1',
          ...(always !== undefined && { always }),
        },
        optional: false,
        createdAt: ago(HOUR),
        expiresAt: NOW,
      })
    await permission('a-perm')
    await permission('a-always', true)

    const owner = (await list('owner')).items
    expect(owner.find((i) => i.id === 'a-perm')).toMatchObject({
      type: 'permission',
      optional: false,
      permission: {
        action: 'EDIT',
        toolName: 'Edit',
        command: null,
        path: 'src/app.ts',
        always: false,
      },
      canAlways: true,
    })
    expect(owner.find((i) => i.id === 'a-perm')).not.toHaveProperty('hire')
    expect(owner.find((i) => i.id === 'a-always')?.permission?.always).toBe(
      true,
    )
    expect((await list('admin')).items[0]?.canAlways).toBe(true)
    expect((await list('member', ['p1'])).items[0]?.canAlways).toBe(false)
  })

  it('expired blocking approval appears in the queue with the task', async () => {
    const plan = await seedPlan(repos, { tasks: [{ squadId: 'launches' }] })
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-2',
      slug: 'app',
    })
    const work = topTask(repos, plan.id, 1)
    const [sub] = await repos.plans.createSubtasks(work.id, [
      { title: 'Texto', detail: '', assigneeId: 'agent-1' },
    ])
    // expirou há 30 h (fora da janela de 24 h): segue na fila porque segura o passo
    await pauseOnExpiredApproval(repos, sub!, {
      approvalId: 'x-blocking',
      runId: 'run-b',
      agentId: 'agent-1',
      role: 'work',
      expiresAt: ago(30 * HOUR),
    })
    await pauseOnExpiredApproval(repos, topTask(repos, other.id, 1), {
      approvalId: 'x-p2',
      runId: 'run-p2',
      agentId: 'agent-1',
      role: 'distribute',
      projectId: 'p2',
    })
    // expirados que não seguram nada: o recente aparece como hoje, o antigo some
    await pauseOnExpiredApproval(repos, topTask(repos, plan.id, 2), {
      approvalId: 'x-recent',
      runId: 'run-r',
      agentId: 'agent-1',
      role: 'verify',
    })
    setTask(repos, topTask(repos, plan.id, 2).id, { status: 'working' })
    await pauseOnExpiredApproval(repos, topTask(repos, plan.id, 3), {
      approvalId: 'x-old',
      runId: 'run-o',
      agentId: 'agent-1',
      role: 'document',
      expiresAt: ago(30 * HOUR),
    })
    setTask(repos, topTask(repos, plan.id, 3).id, { status: 'cancelled' })
    await request('p-new', 'p1', ago(HOUR))

    const member = await list('member', ['p1'])
    expect(member.items.map((i) => [i.id, i.status, i.state])).toEqual([
      ['p-new', 'pending', undefined],
      ['x-blocking', 'expired', 'expired_blocking'],
      ['x-recent', 'expired', undefined],
    ])
    expect(member.items[1]!.task).toStrictEqual({
      planId: plan.id,
      taskId: work.id,
      n: 1,
      title: 'Tarefa 1',
    })
    expect(member.items[2]).not.toHaveProperty('task')
    expect(member.pendingCount).toBe(2)

    const owner = await list('owner')
    expect(
      owner.items
        .filter((i) => i.state === 'expired_blocking')
        .map((i) => i.id),
      // do mais novo para o mais antigo, como os outros
    ).toEqual(['x-p2', 'x-blocking'])
    expect(owner.pendingCount).toBe(3)
  })
})
