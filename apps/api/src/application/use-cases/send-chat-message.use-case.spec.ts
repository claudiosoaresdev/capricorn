import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  type CloudCommand,
  findCatalogRole,
  type Personality,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { companiesOf, seedSpend } from '../../testing/spending-world.js'
import { ConflictError, PaymentRequiredError } from '../errors.js'
import { RunHub } from '../services/run-hub.js'
import { SendChatMessage } from './send-chat-message.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let useCase: SendChatMessage

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  let id = 0
  useCase = new SendChatMessage({
    ...repos,
    companies: companiesOf({ id: 'acme', name: 'Acme' }),
    hub,
    clock: { now: () => NOW },
    ids: { next: () => `id-${++id}` },
  })
  await seedAgentWorld(repos)
})

const input = (
  overrides: Partial<Parameters<SendChatMessage['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  agentId: 'agent-1',
  text: 'Qual framework o site usa?',
  ...overrides,
})

const nothingStored = () => {
  expect(repos.data.chats.size).toBe(0)
  expect(repos.data.messages).toEqual([])
  expect(repos.data.runs.size).toBe(0)
  expect(repos.data.commands.size).toBe(0)
}

describe('SendChatMessage', () => {
  it('offline runner: message queued, 202 with runner offline', async () => {
    const result = await useCase.execute(input())

    expect(result).toEqual({
      messageId: expect.any(String),
      runId: expect.any(String),
      runner: 'offline',
    })
    const [chat] = [...repos.data.chats.values()]
    expect(chat).toMatchObject({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-ana',
    })
    expect(repos.data.messages).toEqual([
      {
        id: result.messageId,
        chatId: chat!.id,
        role: 'person',
        text: 'Qual framework o site usa?',
        status: 'queued',
        runId: result.runId,
        createdAt: NOW,
      },
    ])
    expect(repos.data.runs.get(result.runId)).toMatchObject({
      status: 'queued',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: chat!.id,
    })
    const pending = await repos.cloudCommands.listPending('runner-1')
    expect(pending).toEqual([
      {
        id: expect.any(String),
        runnerId: 'runner-1',
        type: 'chat.message',
        payload: {
          type: 'chat.message',
          runId: result.runId,
          projectId: 'p1',
          agentId: 'agent-1',
          chatId: chat!.id,
          text: 'Qual framework o site usa?',
          history: [],
          agent: expect.objectContaining({
            agentId: 'agent-1',
            name: 'agent-1',
          }),
          // recruta sem restrição no projeto: só ler sozinho
          permissions: {
            READ: 'allow',
            EDIT: 'ask',
            RUN_COMMAND: 'ask',
            PUSH: 'ask',
            MERGE: 'ask',
          },
        },
        createdAt: NOW,
      },
    ])
  })

  it('chat.message leva o nível de cada ação: rank, matriz do projeto e exceções', async () => {
    seedAgent(repos, { id: 'agent-1', name: 'Iara', rank: 'operator' })
    repos.data.rankRestrictions.set('p1', [
      {
        rank: 'OPERATOR',
        allowedActions: ['READ', 'RUN_COMMAND'],
        deniedActions: ['PUSH'],
        approvalActions: ['EDIT'],
      },
    ])
    await repos.permissionExceptions.create({
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'MERGE',
      grantedById: 'user-ana',
      grantedAtRank: 'OPERATOR',
    })

    await useCase.execute(input())

    const [command] = await repos.cloudCommands.listPending('runner-1')
    const payload = command!.payload as Extract<
      CloudCommand,
      { type: 'chat.message' }
    >['payload']
    expect(payload.permissions).toEqual({
      READ: 'allow',
      EDIT: 'ask',
      // o ✓ do projeto libera mesmo acima do rank
      RUN_COMMAND: 'allow',
      PUSH: 'deny',
      MERGE: 'allow',
    })
  })

  it('chat.message carries the hired agent brief with personality and profile', async () => {
    const personality: Personality = {
      tone: 'warm',
      pace: 'concise',
      stance: 'bold',
      reporting: 'bullets',
      blurb: 'Calorosa e rápida.',
    }
    const profile = { company: ['Vende café'], people: ['Ana'], work: [] }
    seedSquad(repos, {
      id: 'squad-1',
      name: 'Lançamentos',
      sector: 'marketing',
    })
    seedAgent(repos, {
      id: 'agent-1',
      name: 'Iara',
      rank: 'operator',
      roleId: 'marketing.campaign-strategist',
      sector: 'marketing',
      squadId: 'squad-1',
      personality,
      // acima do rank (o rank caiu depois): vai o mais forte do rank
      modelId: 'opus-5.5',
      workModelId: 'haiku-5.5',
      memoryProfile: profile,
    })

    await useCase.execute(input())

    const [command] = await repos.cloudCommands.listPending('runner-1')
    const payload = command!.payload as Extract<
      CloudCommand,
      { type: 'chat.message' }
    >['payload']
    const role = findCatalogRole('marketing.campaign-strategist')!
    expect(payload.agent).toEqual({
      agentId: 'agent-1',
      name: 'Iara',
      roleId: role.id,
      roleTitle: role.title,
      sector: 'marketing',
      responsibilities: role.responsibilities,
      personality,
      rank: 'operator',
      modelId: 'sonnet-5.5',
      workModelId: 'haiku-5.5',
      squadName: 'Lançamentos',
      // único do squad e a função lidera: o líder efetivo é ela mesma
      squadLeaderName: 'Iara',
      profile,
    })
  })

  it('Capri brief carries planning with every squad', async () => {
    seedSquad(repos, { id: 'squad-core', name: 'Core', sector: 'technology' })
    seedSquad(repos, {
      id: 'squad-mkt',
      name: 'Lançamentos',
      sector: 'marketing',
    })
    seedSquad(repos, {
      id: 'squad-beta',
      name: 'Da Beta',
      sector: 'technology',
      companyId: 'beta',
    })
    seedAgent(repos, {
      id: 'agent-1',
      name: 'Capri',
      rank: 'legend',
      roleId: 'board.director',
      sector: 'board',
    })
    seedAgent(repos, {
      id: 'agent-2',
      name: 'Iara',
      rank: 'recruit',
      roleId: 'technology.qa',
      sector: 'technology',
      squadId: 'squad-core',
    })
    seedAgent(repos, {
      id: 'agent-3',
      name: 'Sage',
      rank: 'specialist',
      roleId: 'marketing.campaign-strategist',
      sector: 'marketing',
      squadId: 'squad-mkt',
    })
    seedAgent(repos, {
      id: 'agent-4',
      name: 'Bia',
      rank: 'recruit',
      roleId: 'marketing.copywriter',
      sector: 'marketing',
      squadId: 'squad-mkt',
    })

    await useCase.execute(input())
    await useCase.execute(input({ agentId: 'agent-4' }))

    const [capri, bia] = (
      await repos.cloudCommands.listPending('runner-1')
    ).map(
      (c) =>
        (
          c.payload as Extract<
            CloudCommand,
            { type: 'chat.message' }
          >['payload']
        ).agent,
    )
    expect(capri!.squadLeaderName).toBeNull()
    expect(capri!.planning).toEqual({
      squads: [
        // QA não lidera: o Core fica sem líder
        {
          id: 'squad-core',
          name: 'Core',
          sector: 'technology',
          leaderName: null,
        },
        {
          id: 'squad-mkt',
          name: 'Lançamentos',
          sector: 'marketing',
          leaderName: 'Sage',
        },
      ],
    })
    expect(bia).not.toHaveProperty('planning')
    expect(bia!.squadLeaderName).toBe('Sage')
  })

  it('brief uses a company role of the same company, not of another one', async () => {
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
      createdByUserId: 'user-ana',
      createdAt: NOW,
    })
    await repos.agentRoles.create({
      id: 'role-beta',
      companyId: 'beta',
      sector: 'finance',
      title: 'Da Beta',
      summary: 'Outra empresa.',
      responsibilities: [],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'user-ana',
      createdAt: NOW,
    })
    seedAgent(repos, { id: 'agent-1', name: 'Bia', roleId: 'role-own' })
    seedAgent(repos, { id: 'agent-2', name: 'Lia', roleId: 'role-beta' })

    await useCase.execute(input())
    await useCase.execute(input({ agentId: 'agent-2' }))

    const briefs = (await repos.cloudCommands.listPending('runner-1')).map(
      (c) =>
        (
          c.payload as Extract<
            CloudCommand,
            { type: 'chat.message' }
          >['payload']
        ).agent,
    )
    expect(briefs[0]).toMatchObject({
      roleId: 'role-own',
      roleTitle: 'Caçador de leads',
      sector: 'finance',
      responsibilities: ['Lista leads'],
    })
    expect(briefs[1]).toMatchObject({
      roleId: 'role-beta',
      roleTitle: 'Agente',
    })
  })

  it('manda hiring só para quem pode contratar e grava o squad na execução', async () => {
    seedSquad(repos, { id: 'squad-core', name: 'Core', sector: 'technology' })
    seedSquad(repos, {
      id: 'squad-mkt',
      name: 'Lançamentos',
      sector: 'marketing',
    })
    seedSquad(repos, {
      id: 'squad-beta',
      name: 'Da Beta',
      sector: 'technology',
      companyId: 'beta',
    })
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
      createdByUserId: 'user-ana',
      createdAt: NOW,
    })
    seedAgent(repos, {
      id: 'agent-1',
      name: 'Capri',
      rank: 'legend',
      roleId: 'board.director',
      sector: 'board',
    })
    seedAgent(repos, {
      id: 'agent-2',
      name: 'Iara',
      rank: 'recruit',
      roleId: 'technology.qa',
      sector: 'technology',
      squadId: 'squad-core',
    })

    const capri = await useCase.execute(input())
    const recruit = await useCase.execute(input({ agentId: 'agent-2' }))

    const [capriBrief, recruitBrief] = (
      await repos.cloudCommands.listPending('runner-1')
    ).map(
      (c) =>
        (
          c.payload as Extract<
            CloudCommand,
            { type: 'chat.message' }
          >['payload']
        ).agent,
    )
    const hiring = capriBrief!.hiring!
    expect(hiring.roles).toContainEqual({
      id: 'technology.qa',
      title: findCatalogRole('technology.qa')!.title,
      sector: 'technology',
    })
    expect(hiring.roles).toContainEqual({
      id: 'role-own',
      title: 'Caçador de leads',
      sector: 'finance',
    })
    expect(hiring.roles.some((r) => r.id === 'board.director')).toBe(false)
    expect(hiring.squads).toEqual([
      { id: 'squad-core', name: 'Core', sector: 'technology' },
      { id: 'squad-mkt', name: 'Lançamentos', sector: 'marketing' },
    ])
    expect(recruitBrief).not.toHaveProperty('hiring')
    expect(repos.data.runs.get(capri.runId)?.squadId).toBeNull()
    expect(repos.data.runs.get(recruit.runId)?.squadId).toBe('squad-core')
  })

  it('agent gone before the brief is built gets 404, nothing stored', async () => {
    vi.spyOn(repos.agents, 'findDetail').mockResolvedValueOnce(null)

    const attempt = useCase.execute(input())

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({
      code: 'not_found',
      message: 'Agente não encontrado.',
    })
    nothingStored()
  })

  it('online runner: enqueues first, then sends the same command', async () => {
    const sent: CloudCommand[] = []
    let pendingAtSend: unknown[] = []
    hub.attach('runner-1', {
      send: (command) => {
        sent.push(command)
        pendingAtSend = [...repos.data.commands.keys()]
      },
    })

    const result = await useCase.execute(input())

    expect(result.runner).toBe('online')
    expect(sent).toHaveLength(1)
    expect(pendingAtSend).toEqual([sent[0]!.id])
    expect(sent[0]).toMatchObject({
      type: 'chat.message',
      payload: { runId: result.runId, text: 'Qual framework o site usa?' },
    })
  })

  it('runner that drops while sending counts as offline (the command stays queued)', async () => {
    hub.attach('runner-1', {
      send: () => {
        throw new Error('socket fechado')
      },
    })

    const result = await useCase.execute(input())

    expect(result.runner).toBe('offline')
    expect(repos.data.commands.size).toBe(1)
  })

  it('history has at most 20 messages, oldest first', async () => {
    const chat = await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-ana',
    })
    for (let i = 1; i <= 25; i++) {
      await repos.chatMessages.create({
        chatId: chat.id,
        role: i % 2 ? 'person' : 'agent',
        text: `msg ${i}`,
        status: 'done',
      })
    }

    await useCase.execute(input({ text: 'e agora?' }))

    const [command] = await repos.cloudCommands.listPending('runner-1')
    const payload = command!.payload as Extract<
      CloudCommand,
      { type: 'chat.message' }
    >['payload']
    expect(payload.text).toBe('e agora?')
    expect(payload.history).toHaveLength(20)
    expect(payload.history[0]).toEqual({ role: 'agent', text: 'msg 6' })
    expect(payload.history.at(-1)).toEqual({ role: 'person', text: 'msg 25' })
  })

  it('history leaves out failed messages (errors are not context for the model)', async () => {
    const chat = await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-ana',
    })
    const messages = [
      ['person', 'oi', 'done'],
      ['agent', 'olá', 'done'],
      ['person', 'e o site?', 'failed'],
      ['agent', 'Faça login no Claude Code pelo terminal.', 'failed'],
      ['person', 'e agora?', 'done'],
      ['agent', 'Next.', 'done'],
    ] as const
    for (const [role, text, status] of messages) {
      await repos.chatMessages.create({ chatId: chat.id, role, text, status })
    }

    await useCase.execute(input({ text: 'valeu' }))

    const [command] = await repos.cloudCommands.listPending('runner-1')
    const payload = command!.payload as Extract<
      CloudCommand,
      { type: 'chat.message' }
    >['payload']
    expect(payload.history).toEqual([
      { role: 'person', text: 'oi' },
      { role: 'agent', text: 'olá' },
      { role: 'person', text: 'e agora?' },
      { role: 'agent', text: 'Next.' },
    ])
  })

  it('project without runner returns 409 with pt-BR message, nothing stored', async () => {
    const attempt = useCase.execute(input({ projectId: 'p2' }))

    await expect(attempt).rejects.toThrow(ConflictError)
    await expect(attempt).rejects.toMatchObject({
      code: 'project_without_runner',
      message: 'Abra este projeto no Capricorn de um computador.',
    })
    nothingStored()
  })

  it('a failure while enqueueing rolls back the chat message and the run', async () => {
    vi.spyOn(repos.cloudCommands, 'enqueue').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute(input())).rejects.toThrow('banco caiu')

    expect(repos.data.messages).toEqual([])
    expect(repos.data.runs.size).toBe(0)
  })

  it.each([
    ['member outside project', { ability: abilityOf('member', ['p2']) }],
    ['project of another company', { projectId: 'p-beta' }],
    ['project that does not exist', { projectId: 'nada' }],
  ])('%s gets 404 (project not found)', async (_name, overrides) => {
    const attempt = useCase.execute(input(overrides))

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({
      code: 'not_found',
      message: 'Projeto não encontrado.',
    })
    nothingStored()
  })

  it.each([['agent-beta'], ['nada']])(
    'agent %s outside the company gets 404',
    async (agentId) => {
      const attempt = useCase.execute(input({ agentId }))

      await expect(attempt).rejects.toMatchObject({
        code: 'not_found',
        message: 'Agente não encontrado.',
      })
      nothingStored()
    },
  )

  it('member of the project can talk to the agent', async () => {
    const result = await useCase.execute(
      input({ ability: abilityOf('member', ['p1']) }),
    )

    expect(result.runner).toBe('offline')
  })
})

describe('SendChatMessage: limites do mês', () => {
  const setLimit = (squadId: string | null, amountUsd: number) =>
    repos.spending.setLimit({
      companyId: 'acme',
      squadId,
      amountUsd,
      userId: 'u1',
      now: NOW,
    })

  beforeEach(() => {
    seedSquad(repos, { id: 'docs', name: 'Squad Docs', sector: 'technology' })
    seedSquad(repos, { id: 'busca', name: 'Squad Busca', sector: 'marketing' })
    seedAgent(repos, { id: 'agent-1', name: 'Iara', squadId: 'docs' })
    seedAgent(repos, { id: 'agent-2', name: 'Kim', squadId: 'busca' })
    seedAgent(repos, {
      id: 'capri',
      name: 'Capri',
      rank: 'legend',
      roleId: 'board.director',
    })
  })

  const send = (agentId: string) => useCase.execute(input({ agentId }))

  /** Nada gravado além das execuções já cobradas. */
  const nothingNew = (runsBefore: number) => {
    expect(repos.data.chats.size).toBe(0)
    expect(repos.data.messages).toEqual([])
    expect(repos.data.runs.size).toBe(runsBefore)
    expect(repos.data.commands.size).toBe(0)
  }

  it('squad em 100% → 402 para os agentes dele; outro squad e a Capri seguem', async () => {
    await setLimit('docs', 10)
    seedSpend(repos, { usd: 10, squadId: 'docs' })

    const attempt = send('agent-1')
    await expect(attempt).rejects.toBeInstanceOf(PaymentRequiredError)
    await expect(attempt).rejects.toMatchObject({
      code: 'spending_limit_reached',
      message: 'Os agentes de Squad Docs pararam: o limite do mês acabou.',
    })
    nothingNew(1)
    await expect(send('agent-2')).resolves.toBeDefined()
    await expect(send('capri')).resolves.toBeDefined()
  })

  it('empresa em 100% → 402 para todos, sem gravar mensagem nem comando', async () => {
    await setLimit(null, 20)
    seedSpend(repos, { usd: 15, squadId: 'docs' })
    seedSpend(repos, { usd: 5 })

    for (const agentId of ['agent-1', 'agent-2', 'capri']) {
      await expect(send(agentId)).rejects.toMatchObject({
        code: 'spending_limit_reached',
        message: 'Os agentes pararam: o limite do mês da empresa acabou.',
      })
    }
    nothingNew(2)
  })

  it('gasto do mês passado não conta', async () => {
    await setLimit(null, 20)
    await setLimit('docs', 10)
    seedSpend(repos, {
      usd: 100,
      squadId: 'docs',
      at: new Date('2026-10-31T12:00:00Z'),
    })

    await expect(send('agent-1')).resolves.toBeDefined()
  })

  it('a execução nova conta para o squad do agente', async () => {
    const { runId } = await send('agent-1')

    expect(repos.data.runs.get(runId)?.squadId).toBe('docs')
  })
})
