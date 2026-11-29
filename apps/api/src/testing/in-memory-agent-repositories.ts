import {
  type LeaderMode,
  type MemoryProfile,
  nameKey,
  PERMISSION_LEVELS,
  type Personality,
  type Sector,
} from '@capricorn/agents'
import type { RecordingAuditLog } from '@capricorn/auth/testing'
import {
  type AgentChatSummary,
  type AgentDetailRecord,
  type AgentRankName,
  type AgentRecord,
  type AgentRoleRecord,
  type ApprovalRecord,
  type ApprovalView,
  type ChatMessageRecord,
  type ChatRecord,
  type CloudCommandRecord,
  type MentionRecord,
  NameTakenError,
  type OpenMention,
  type PermissionExceptionRecord,
  type PlanRecord,
  PlanSlugTakenError,
  type PlanWithTasks,
  type PostRecord,
  type ProjectRecord,
  type ProjectRunnerRecord,
  type RankRestrictionInput,
  type RunEventRecord,
  type RunnerRecord,
  type RunnerRequestRecord,
  type RunRecord,
  sortPlanTasks,
  type SpendingLimitRecord,
  SquadNameTakenError,
  type TaskRecord,
  TeamExistsError,
  type TeamTree,
  type TeamTreeAgent,
  type TeamTreePerson,
  type ThreadRecord,
  type ThreadSummary,
} from '@capricorn/database'

import type { AgentRepositories } from '../application/ports/outbound/agent-repositories.port.js'

const EPOCH = new Date('2026-01-01T00:00:00Z')

/** Agente em memória: os campos da contratação são opcionais (os agentes do marco 1 só têm id, empresa e nome). */
export type InMemoryAgent = AgentRecord & {
  rank?: AgentRankName
  iconFace?: number | null
  iconScheme?: 'a' | 'b' | null
  sector?: Sector | null
  roleId?: string | null
  personality?: unknown
  modelId?: string | null
  workModelId?: string | null
  squadId?: string | null
  hiredAt?: Date
  hiredByUserId?: string | null
  rankLocked?: boolean
  memoryProfile?: MemoryProfile | null
  memoryProfileUpdatedAt?: Date | null
}

export type InMemoryTeam = {
  id: string
  companyId: string
  sector: Sector
  createdAt: Date
}

export type InMemorySquad = {
  id: string
  companyId: string
  teamId: string
  name: string
  createdAt: Date
  leaderMode?: LeaderMode
  leaderId?: string | null
  leaderSetByUserId?: string | null
  createdByUserId?: string | null
}

const byCreatedAt = <T extends { createdAt: Date }>(a: T, b: T) =>
  a.createdAt.getTime() - b.createdAt.getTime()

/** Planos que o varredor olha (como no banco). */
const ACTIVE_PLAN_STATUSES: readonly PlanRecord['status'][] = [
  'running',
  'paused',
  'no_credit',
  'failed',
]

/**
 * Repositórios dos agentes em memória, com os dados expostos para os specs conferirem.
 * `audit`: a auditoria gravada (a mesma do auth) que `auditEvents` lê; sem ela, uma vazia.
 */
export function createInMemoryAgentRepositories(
  options: { audit?: Pick<RecordingAuditLog, 'events'> } = {},
) {
  const audit = options.audit ?? { events: [] }
  let sequence = 0
  const nextId = (prefix: string) => `${prefix}-${++sequence}`
  const data = {
    projects: new Map<string, ProjectRecord>(),
    agents: new Map<string, InMemoryAgent>(),
    teams: new Map<string, InMemoryTeam>(),
    squads: new Map<string, InMemorySquad>(),
    agentRoles: new Map<string, AgentRoleRecord>(),
    runners: new Map<string, RunnerRecord>(),
    projectRunners: new Map<string, ProjectRunnerRecord>(),
    commands: new Map<string, CloudCommandRecord & { ackedAt: Date | null }>(),
    chats: new Map<string, ChatRecord>(),
    messages: [] as ChatMessageRecord[],
    runs: new Map<string, RunRecord>(),
    runEvents: new Map<string, RunEventRecord>(),
    approvals: new Map<string, ApprovalRecord>(),
    /** Pedidos da nuvem ao runner (escolher pasta, ler pasta, ligar projeto). */
    runnerRequests: new Map<string, RunnerRequestRecord>(),
    /** Membros de cada projeto (id do vínculo com a empresa). */
    projectMembers: [] as { projectId: string; membershipId: string }[],
    /** Restrições por rank de cada projeto aberto pela interface. */
    rankRestrictions: new Map<string, RankRestrictionInput[]>(),
    /** Quando o runner foi avisado da decisão de cada pedido de permissão. */
    approvalNotifiedAt: new Map<string, Date>(),
    /** Exceções "Sempre para", com a revogação (no banco, colunas da mesma linha). */
    permissionExceptions: [] as (PermissionExceptionRecord & {
      revokedAt: Date | null
      revokedById: string | null
      revokedReason: string | null
    })[],
    /** Limites de gasto, com o dono da gravação (no banco há uma linha por empresa e squad). */
    limits: [] as (SpendingLimitRecord & { companyId: string })[],
    /** Nome de cada pessoa nos chats e nos pedidos (no banco vem da tabela de usuários). */
    userNames: new Map<string, string>(),
    plans: new Map<string, PlanRecord>(),
    tasks: new Map<string, TaskRecord>(),
    feedThreads: new Map<string, ThreadRecord>(),
    feedPosts: [] as PostRecord[],
    feedMentions: [] as MentionRecord[],
  }

  const person = (userId: string | null | undefined): TeamTreePerson | null =>
    userId ? { userId, name: data.userNames.get(userId) ?? userId } : null
  const runsOf = (agentId: string) =>
    [...data.runs.values()].filter((r) => r.agentId === agentId)
  const treeAgent = (a: InMemoryAgent): TeamTreeAgent => ({
    id: a.id,
    name: a.name,
    rank: a.rank ?? 'recruit',
    iconFace: a.iconFace ?? null,
    iconScheme: a.iconScheme ?? null,
    roleId: a.roleId ?? null,
    hiredAt: a.hiredAt ?? EPOCH,
    activeRuns: runsOf(a.id).filter(
      (r) => r.status === 'queued' || r.status === 'running',
    ).length,
    hasRuns: runsOf(a.id).length > 0,
  })
  /** O squad cujo líder manual saiu volta ao automático. */
  const resetPinnedLeader = (
    left: (agentId: string) => boolean,
    onlySquadId?: string | null,
  ) => {
    for (const squad of data.squads.values()) {
      if (onlySquadId !== undefined && squad.id !== onlySquadId) continue
      if (squad.leaderMode === 'manual' && left(squad.leaderId!)) {
        squad.leaderMode = 'auto'
        squad.leaderId = null
        squad.leaderSetByUserId = null
      }
    }
  }

  // transações em série; erro restaura a cópia tirada no começo (tudo ou nada)
  let queue: Promise<unknown> = Promise.resolve()
  const restore = (snapshot: typeof data) => {
    for (const key of Object.keys(data) as (keyof typeof data)[]) {
      const target = data[key] as Map<string, unknown> | unknown[]
      const source = snapshot[key] as Map<string, unknown> | unknown[]
      if (Array.isArray(target)) {
        target.splice(0, target.length, ...(source as unknown[]))
      } else {
        target.clear()
        for (const [k, v] of source as Map<string, unknown>) target.set(k, v)
      }
    }
  }

  /** O plano com as tarefas (na ordem de `sortPlanTasks`, como no banco) e a execução atual de cada. */
  const withTasks = (plan: PlanRecord): PlanWithTasks => ({
    ...structuredClone(plan),
    tasks: sortPlanTasks(
      [...data.tasks.values()].filter((t) => t.planId === plan.id),
    ).map((t) => {
      const run = t.currentRunId ? data.runs.get(t.currentRunId) : undefined
      return {
        ...structuredClone(t),
        currentRun: run ? { ...run } : null,
      }
    }),
  })
  const newTask = (
    fields: Pick<TaskRecord, 'planId' | 'n' | 'kind' | 'title' | 'acceptance'> &
      Partial<TaskRecord>,
  ): TaskRecord => ({
    id: nextId('task'),
    parentId: null,
    detail: '',
    squadId: null,
    dependsOn: [],
    status: 'pending',
    leaderId: null,
    assigneeId: null,
    verifierId: null,
    attempts: 0,
    reworks: 0,
    outcome: null,
    outcomeNote: null,
    reworkNote: null,
    pendingRole: null,
    solo: false,
    round: 0,
    pausedApprovalId: null,
    failureReason: null,
    currentRunId: null,
    sessionId: null,
    startedAt: null,
    finishedAt: null,
    createdAt: EPOCH,
    ...fields,
  })
  /** Acha a thread pelo critério; senão cria (uma só, como os únicos do banco). */
  const threadOnce = (
    match: (t: ThreadRecord) => boolean,
    fields: Pick<ThreadRecord, 'companyId' | 'projectId'> &
      Partial<ThreadRecord>,
  ): ThreadRecord => {
    const found = [...data.feedThreads.values()].find(match)
    if (found) return { ...found }
    const thread: ThreadRecord = {
      id: nextId('thread'),
      taskId: null,
      generalOf: null,
      createdAt: EPOCH,
      ...fields,
    }
    data.feedThreads.set(thread.id, thread)
    return { ...thread }
  }

  /** As execuções da empresa com `createdAt` em `[from, to)`. */
  const inWindow = (companyId: string, from: Date, to: Date) =>
    [...data.runs.values()].filter(
      (r) =>
        r.companyId === companyId && r.createdAt >= from && r.createdAt < to,
    )

  const toExceptionRecord = ({
    revokedAt: _revokedAt,
    revokedById: _revokedById,
    revokedReason: _revokedReason,
    ...record
  }: (typeof data.permissionExceptions)[number]): PermissionExceptionRecord => ({
    ...record,
  })
  /** O agente (rank de hoje, em maiúsculas como no Prisma) e quem concedeu (sem nome, o id). */
  const exceptionNames = (e: PermissionExceptionRecord) => {
    const agent = data.agents.get(e.agentId)!
    return {
      agentName: agent.name,
      agentRank: (
        agent.rank ?? 'recruit'
      ).toUpperCase() as Uppercase<AgentRankName>,
      grantedByName: data.userNames.get(e.grantedById) ?? e.grantedById,
    }
  }

  const repositories: AgentRepositories = {
    transaction<T>(work: (repos: AgentRepositories) => Promise<T>) {
      const run = queue.then(async () => {
        const snapshot = structuredClone(data)
        try {
          return await work(repositories)
        } catch (error) {
          restore(snapshot)
          throw error
        }
      })
      queue = run.catch(() => undefined)
      return run
    },
    projects: {
      async create(project) {
        const record = {
          id: project.id ?? nextId('project'),
          companyId: project.companyId,
          name: project.name,
          createdAt: project.createdAt ?? EPOCH,
        }
        data.projects.set(record.id, record)
        if (project.membershipId) {
          data.projectMembers.push({
            projectId: record.id,
            membershipId: project.membershipId,
          })
        }
        return { ...record }
      },
      async findManyByIds(ids) {
        return ids.flatMap((id) => {
          const project = data.projects.get(id)
          return project ? [{ ...project }] : []
        })
      },
      async createOpened(input) {
        const { id, companyId, name, createdAt, membershipId } = input
        data.projects.set(id, { id, companyId, name, createdAt })
        data.projectMembers.push({ projectId: id, membershipId })
        data.projectRunners.set(id, {
          projectId: id,
          runnerId: input.runnerId,
          path: input.path,
        })
        data.rankRestrictions.set(id, structuredClone(input.restrictions))
        return { id, name }
      },
      async findRankPolicies(projectId) {
        return structuredClone(data.rankRestrictions.get(projectId) ?? [])
      },
      async setRankCell({ projectId, rank, action, level }) {
        const rows = data.rankRestrictions.get(projectId) ?? []
        let row = rows.find((r) => r.rank === rank)
        if (!row) {
          row = {
            rank,
            allowedActions: [],
            deniedActions: [],
            approvalActions: [],
          }
          rows.push(row)
          data.rankRestrictions.set(projectId, rows)
        }
        const lists = {
          allow: row.allowedActions,
          ask: row.approvalActions,
          deny: row.deniedActions,
        }
        const previous =
          PERMISSION_LEVELS.find((l) => lists[l].includes(action)) ?? null
        for (const l of PERMISSION_LEVELS) {
          lists[l].splice(
            0,
            lists[l].length,
            ...lists[l].filter((a) => a !== action),
          )
        }
        lists[level].push(action)
        return { previous }
      },
      async listForCompany(companyId, projectIds) {
        return [...data.projects.values()]
          .filter(
            (p) =>
              p.companyId === companyId &&
              (projectIds === 'all' || projectIds.includes(p.id)),
          )
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((p) => {
            const link = data.projectRunners.get(p.id)
            const runner = link ? data.runners.get(link.runnerId) : undefined
            return {
              id: p.id,
              name: p.name,
              path: link?.path ?? null,
              runnerId: link?.runnerId ?? null,
              runnerLastSeenAt: runner?.lastSeenAt ?? null,
              runningRuns: [...data.runs.values()].filter(
                (r) =>
                  r.projectId === p.id &&
                  (r.status === 'queued' || r.status === 'running'),
              ).length,
              pendingApprovals: [...data.approvals.values()].filter(
                (a) => a.projectId === p.id && a.status === 'pending',
              ).length,
            }
          })
      },
    },
    agents: {
      async findById(id) {
        const agent = data.agents.get(id)
        return agent
          ? { id: agent.id, companyId: agent.companyId, name: agent.name }
          : null
      },
      async countByCompany(companyId) {
        return [...data.agents.values()].filter(
          (a) => a.companyId === companyId,
        ).length
      },
      async listNameKeys(companyId) {
        return [...data.agents.values()]
          .filter((a) => a.companyId === companyId)
          .map((a) => nameKey(a.name))
      },
      async hire(input) {
        // valida tudo antes de gravar: erro não deixa nada pela metade
        const company = [...data.agents.values()].filter(
          (a) => a.companyId === input.companyId,
        )
        if (company.some((a) => nameKey(a.name) === nameKey(input.name))) {
          throw new NameTakenError()
        }
        let squadId: string
        if ('newName' in input.squad) {
          const { newName } = input.squad
          const taken = [...data.squads.values()].some(
            (sq) => sq.companyId === input.companyId && sq.name === newName,
          )
          if (taken) throw new SquadNameTakenError()
          let team = [...data.teams.values()].find(
            (t) => t.companyId === input.companyId && t.sector === input.sector,
          )
          if (!team) {
            team = {
              id: nextId('team'),
              companyId: input.companyId,
              sector: input.sector,
              createdAt: input.hiredAt,
            }
            data.teams.set(team.id, team)
          }
          squadId = nextId('squad')
          data.squads.set(squadId, {
            id: squadId,
            companyId: input.companyId,
            teamId: team.id,
            name: newName,
            createdAt: input.hiredAt,
            createdByUserId: input.hiredByUserId,
          })
        } else {
          squadId = input.squad.id
        }
        const name = input.name.trim()
        data.agents.set(input.id, {
          id: input.id,
          companyId: input.companyId,
          name,
          rank: 'recruit',
          iconFace: input.iconFace,
          iconScheme: input.iconScheme,
          sector: input.sector,
          roleId: input.roleId,
          personality: input.personality,
          modelId: input.modelId,
          workModelId: input.workModelId,
          squadId,
          hiredAt: input.hiredAt,
          hiredByUserId: input.hiredByUserId,
        })
        return { id: input.id, name, squadId }
      },
      async findDetail(id): Promise<AgentDetailRecord | null> {
        const agent = data.agents.get(id)
        if (!agent) return null
        const squad = agent.squadId ? data.squads.get(agent.squadId) : undefined
        return {
          id: agent.id,
          companyId: agent.companyId,
          name: agent.name,
          nameKey: nameKey(agent.name),
          rank: agent.rank ?? 'recruit',
          rankLocked: agent.rankLocked ?? false,
          iconFace: agent.iconFace ?? null,
          iconScheme: agent.iconScheme ?? null,
          sector: agent.sector ?? null,
          roleId: agent.roleId ?? null,
          personality: (agent.personality as Personality | undefined) ?? null,
          modelId: agent.modelId ?? null,
          workModelId: agent.workModelId ?? null,
          squadId: squad?.id ?? null,
          squadName: squad?.name ?? null,
          teamSector: squad ? data.teams.get(squad.teamId)!.sector : null,
          hiredAt: agent.hiredAt ?? EPOCH,
          hiredByUserId: agent.hiredByUserId ?? null,
          memoryProfile: agent.memoryProfile ?? null,
          memoryProfileUpdatedAt: agent.memoryProfileUpdatedAt ?? null,
        }
      },
      async update(id, patch) {
        const agent = data.agents.get(id)
        if (!agent) throw new Error(`agente ${id} não existe`)
        const { name, ...rest } = patch
        if (name !== undefined) {
          const clash = [...data.agents.values()].some(
            (a) =>
              a.id !== id &&
              a.companyId === agent.companyId &&
              nameKey(a.name) === nameKey(name),
          )
          if (clash) throw new NameTakenError()
          agent.name = name.trim()
        }
        Object.assign(agent, rest)
      },
      async updateMemoryProfile(id, profile, at) {
        const agent = data.agents.get(id)
        if (!agent) throw new Error(`agente ${id} não existe`)
        agent.memoryProfile = structuredClone(profile)
        agent.memoryProfileUpdatedAt = at
      },
    },
    teams: {
      async createTeam({ companyId, sector }) {
        const exists = [...data.teams.values()].some(
          (t) => t.companyId === companyId && t.sector === sector,
        )
        if (exists) throw new TeamExistsError()
        const team = {
          id: nextId('team'),
          companyId,
          sector,
          createdAt: EPOCH,
        }
        data.teams.set(team.id, team)
        return { id: team.id }
      },
      async createSquad(input) {
        // valida antes de gravar: erro não deixa nada pela metade
        const taken = [...data.squads.values()].some(
          (sq) => sq.companyId === input.companyId && sq.name === input.name,
        )
        if (taken) throw new SquadNameTakenError()
        const squad: InMemorySquad = {
          id: nextId('squad'),
          companyId: input.companyId,
          teamId: input.teamId,
          name: input.name,
          createdAt: EPOCH,
          createdByUserId: input.createdByUserId,
        }
        data.squads.set(squad.id, squad)
        for (const id of input.memberIds) {
          const member = data.agents.get(id)
          if (member) member.squadId = squad.id
        }
        resetPinnedLeader((agentId) => input.memberIds.includes(agentId))
        if (input.monthlyLimitUsd !== null) {
          data.limits.push({
            companyId: input.companyId,
            squadId: squad.id,
            amountUsd: input.monthlyLimitUsd,
          })
        }
        return { id: squad.id }
      },
      async findSquad(id) {
        const squad = data.squads.get(id)
        return squad
          ? {
              id: squad.id,
              companyId: squad.companyId,
              teamId: squad.teamId,
              name: squad.name,
              leaderMode: squad.leaderMode ?? 'auto',
              leaderId: squad.leaderId ?? null,
            }
          : null
      },
      async findCapri(companyId) {
        const capri = [...data.agents.values()].find(
          (a) => a.companyId === companyId && a.roleId === 'board.director',
        )
        return capri ? treeAgent(capri) : null
      },
      async setLeader({ squadId, mode, leaderId, setByUserId }) {
        const squad = data.squads.get(squadId)
        if (!squad) throw new Error(`squad ${squadId} não existe`)
        squad.leaderMode = mode
        squad.leaderId = mode === 'manual' ? leaderId : null
        squad.leaderSetByUserId = setByUserId
      },
      async moveAgent({ agentId, squadId }) {
        const agent = data.agents.get(agentId)
        if (!agent) throw new Error(`agente ${agentId} não existe`)
        const fromSquadId = agent.squadId ?? null
        agent.squadId = squadId
        if (fromSquadId !== squadId) {
          resetPinnedLeader((id) => id === agentId, fromSquadId)
        }
        return { fromSquadId }
      },
      async listTree(companyId): Promise<TeamTree[]> {
        return [...data.teams.values()]
          .filter((t) => t.companyId === companyId)
          .sort(byCreatedAt)
          .map((team) => ({
            id: team.id,
            sector: team.sector,
            createdAt: team.createdAt,
            squads: [...data.squads.values()]
              .filter((sq) => sq.teamId === team.id)
              .sort(byCreatedAt)
              .map((squad) => ({
                id: squad.id,
                name: squad.name,
                createdAt: squad.createdAt,
                leaderMode: squad.leaderMode ?? 'auto',
                leaderId: squad.leaderId ?? null,
                leaderSetBy: person(squad.leaderSetByUserId),
                createdBy: person(squad.createdByUserId),
                agents: [...data.agents.values()]
                  .filter((a) => a.squadId === squad.id)
                  .map(treeAgent)
                  .sort((x, y) => x.hiredAt.getTime() - y.hiredAt.getTime()),
              })),
          }))
      },
    },
    agentRoles: {
      async listByCompany(companyId) {
        return [...data.agentRoles.values()]
          .filter((r) => r.companyId === companyId)
          .sort(byCreatedAt)
          .map((r) => structuredClone(r))
      },
      async create(role) {
        data.agentRoles.set(role.id, structuredClone(role))
        return structuredClone(role)
      },
      async findById(id) {
        const role = data.agentRoles.get(id)
        return role ? structuredClone(role) : null
      },
    },
    runners: {
      async upsert(runner) {
        const existing = [...data.runners.values()].find(
          (r) => r.sessionId === runner.sessionId,
        )
        const record = { ...runner, id: existing?.id ?? runner.id }
        data.runners.set(record.id, record)
        return { ...record }
      },
      async markSeen(id, at, connectedAt) {
        const runner = data.runners.get(id)
        if (!runner) throw new Error(`runner ${id} não existe`)
        runner.lastSeenAt = at
        if (connectedAt) runner.connectedAt = connectedAt
      },
      async findLatestByUser(userId) {
        return [...data.runners.values()]
          .filter((r) => r.userId === userId)
          .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
          .map((r) => ({ ...r }))
      },
    },
    projectRunners: {
      async upsertMany(runnerId, items) {
        for (const { projectId, path } of items) {
          data.projectRunners.set(projectId, { projectId, runnerId, path })
        }
      },
      async findByProject(projectId) {
        const found = data.projectRunners.get(projectId)
        return found ? { ...found } : null
      },
      async findByRunnerAndPath(runnerId, path) {
        const found = [...data.projectRunners.values()].find(
          (l) => l.runnerId === runnerId && l.path === path,
        )
        return found ? { ...found } : null
      },
      async listByRunner(runnerId) {
        return [...data.projectRunners.values()]
          .filter((l) => l.runnerId === runnerId)
          .map((l) => ({ ...l }))
      },
      async deleteByProject(projectId) {
        data.projectRunners.delete(projectId)
      },
    },
    runnerRequests: {
      async create(request) {
        const record: RunnerRequestRecord = {
          ...request,
          payload: structuredClone(
            request.payload,
          ) as RunnerRequestRecord['payload'],
          status: 'pending',
          result: null,
          errorCode: null,
          errorMessage: null,
          completedAt: null,
        }
        data.runnerRequests.set(record.id, record)
        return structuredClone(record)
      },
      async findById(id) {
        const found = data.runnerRequests.get(id)
        return found ? structuredClone(found) : null
      },
      async complete(id, runnerId, outcome, at) {
        const found = data.runnerRequests.get(id)
        if (
          found?.runnerId !== runnerId ||
          found.status !== 'pending' ||
          found.expiresAt <= at
        ) {
          return false
        }
        if (outcome.status === 'done') {
          found.result = structuredClone(
            outcome.result,
          ) as RunnerRequestRecord['result']
        } else {
          found.errorCode = outcome.errorCode
          found.errorMessage = outcome.errorMessage
        }
        found.status = outcome.status
        found.completedAt = at
        return true
      },
    },
    cloudCommands: {
      async enqueue(command) {
        data.commands.set(command.id, {
          id: command.id,
          runnerId: command.runnerId,
          type: command.type,
          payload: command.payload,
          createdAt: command.createdAt ?? EPOCH,
          ackedAt: null,
        })
      },
      async listPending(runnerId) {
        return [...data.commands.values()]
          .filter((c) => c.runnerId === runnerId && c.ackedAt === null)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map(({ ackedAt: _ackedAt, ...command }) => command)
      },
      async retarget(runnerId, projectIds) {
        let moved = 0
        for (const command of data.commands.values()) {
          const payload = command.payload as {
            projectId?: string
            runId?: string
          }
          const projectId =
            payload.projectId ?? data.runs.get(payload.runId ?? '')?.projectId
          if (
            command.ackedAt === null &&
            command.runnerId !== runnerId &&
            projectId !== undefined &&
            projectIds.includes(projectId)
          ) {
            command.runnerId = runnerId
            moved += 1
          }
        }
        return moved
      },
      async ack(runnerId, id, at) {
        const command = data.commands.get(id)
        if (command?.runnerId === runnerId && command.ackedAt === null) {
          command.ackedAt = at
        }
      },
    },
    chats: {
      async findOrCreate(key) {
        const existing = [...data.chats.values()].find(
          (c) =>
            c.projectId === key.projectId &&
            c.agentId === key.agentId &&
            c.userId === key.userId,
        )
        if (existing) return { ...existing }
        const chat = { id: nextId('chat'), ...key, createdAt: EPOCH }
        data.chats.set(chat.id, chat)
        return { ...chat }
      },
      async findByKey(key) {
        const found = [...data.chats.values()].find(
          (c) =>
            c.projectId === key.projectId &&
            c.agentId === key.agentId &&
            c.userId === key.userId,
        )
        return found ? { ...found } : null
      },
      async findById(id) {
        const chat = data.chats.get(id)
        return chat ? { ...chat } : null
      },
      async listByAgent(agentId, { projectIds, limit }) {
        return [...data.chats.values()]
          .filter(
            (c) =>
              c.agentId === agentId &&
              (projectIds === undefined || projectIds.includes(c.projectId)),
          )
          .flatMap((chat): AgentChatSummary[] => {
            const last = data.messages
              .filter((m) => m.chatId === chat.id)
              .at(-1)
            if (!last) return []
            return [
              {
                chatId: chat.id,
                projectId: chat.projectId,
                projectName: data.projects.get(chat.projectId)!.name,
                userId: chat.userId,
                userName: data.userNames.get(chat.userId) ?? chat.userId,
                lastMessage: last.text,
                at: last.createdAt,
              },
            ]
          })
          .sort((a, b) => b.at.getTime() - a.at.getTime())
          .slice(0, limit)
      },
    },
    chatMessages: {
      async create(message) {
        const record: ChatMessageRecord = {
          id: message.id ?? nextId('message'),
          chatId: message.chatId,
          role: message.role,
          text: message.text,
          status: message.status,
          runId: message.runId ?? null,
          createdAt: message.createdAt ?? EPOCH,
        }
        data.messages.push(record)
        return { ...record }
      },
      async listByChat(chatId, limit) {
        return data.messages
          .filter((m) => m.chatId === chatId)
          .slice(-limit)
          .map((m) => ({ ...m }))
      },
      async updateStatus(id, status, runId) {
        const message = data.messages.find((m) => m.id === id)
        if (!message) throw new Error(`mensagem ${id} não existe`)
        message.status = status
        if (runId) message.runId = runId
      },
      async updateStatusByRun(runId, role, status) {
        for (const message of data.messages) {
          if (message.runId === runId && message.role === role) {
            message.status = status
          }
        }
      },
    },
    runs: {
      async create(run) {
        const record: RunRecord = {
          id: run.id ?? nextId('run'),
          ...run,
          squadId: run.squadId ?? null,
          taskId: run.taskId ?? null,
          threadId: run.threadId ?? null,
          taskRole: run.taskRole ?? null,
          resultText: null,
          status: 'queued',
          error: null,
          sessionId: null,
          costUsd: 0,
          inputTokens: 0,
          outputTokens: 0,
          createdAt: EPOCH,
          finishedAt: null,
        }
        data.runs.set(record.id, record)
        return { ...record }
      },
      async update(id, patch) {
        const run = data.runs.get(id)
        if (!run) throw new Error(`execução ${id} não existe`)
        Object.assign(run, patch)
        return { ...run }
      },
      async findById(id) {
        const run = data.runs.get(id)
        return run ? { ...run } : null
      },
      async transition(id, from, patch) {
        const run = data.runs.get(id)
        if (!run || !from.includes(run.status)) return false
        Object.assign(run, patch)
        return true
      },
      async listActiveByAgent(agentId) {
        return runsOf(agentId)
          .filter((r) => r.status === 'queued' || r.status === 'running')
          .sort(byCreatedAt)
          .map((r) => ({ ...r }))
      },
    },
    plans: {
      async createDraft({ tasks, ...input }) {
        // valida antes de gravar: erro não deixa nada pela metade
        const taken = [...data.plans.values()].some(
          (p) => p.projectId === input.projectId && p.slug === input.slug,
        )
        if (taken) throw new PlanSlugTakenError()
        for (const plan of data.plans.values()) {
          if (
            plan.chatId === input.chatId &&
            plan.status === 'awaiting_start'
          ) {
            plan.status = 'replaced'
          }
        }
        const plan: PlanRecord = {
          ...input,
          id: input.id ?? nextId('plan'),
          status: 'awaiting_start',
          startedByUserId: null,
          startedAt: null,
          finishedAt: null,
          cancelledByUserId: null,
          createdAt: input.createdAt ?? EPOCH,
        }
        data.plans.set(plan.id, plan)
        for (const { id, createdAt, ...task } of tasks) {
          const record = newTask({
            ...task,
            planId: plan.id,
            dependsOn: [...(task.dependsOn ?? [])],
            createdAt: createdAt ?? plan.createdAt,
          })
          if (id) record.id = id
          data.tasks.set(record.id, record)
        }
        return structuredClone(plan)
      },
      async findById(id) {
        const plan = data.plans.get(id)
        return plan ? structuredClone(plan) : null
      },
      async listByProject(projectId) {
        return [...data.plans.values()]
          .filter((p) => p.projectId === projectId)
          .sort((a, b) => byCreatedAt(b, a))
          .map(withTasks)
      },
      async listActive() {
        return [...data.plans.values()]
          .filter((p) => ACTIVE_PLAN_STATUSES.includes(p.status))
          .sort(byCreatedAt)
          .map(withTasks)
      },
      async transitionPlan(id, from, patch) {
        const plan = data.plans.get(id)
        if (!plan || !from.includes(plan.status)) return false
        Object.assign(plan, patch)
        return true
      },
      async updateTask(id, patch, guard = {}) {
        const task = data.tasks.get(id)
        if (
          !task ||
          (guard.status && !guard.status.includes(task.status)) ||
          (guard.currentRunId !== undefined &&
            task.currentRunId !== guard.currentRunId)
        ) {
          return false
        }
        // como o Prisma: campo `undefined` no patch não muda nada
        const defined = Object.entries(patch).filter(([, v]) => v !== undefined)
        Object.assign(task, structuredClone(Object.fromEntries(defined)))
        return true
      },
      async createSubtasks(parentId, subtasks) {
        const parent = data.tasks.get(parentId)
        if (!parent) throw new Error(`tarefa ${parentId} não existe`)
        const start = Math.max(
          0,
          ...[...data.tasks.values()]
            .filter((t) => t.parentId === parentId)
            .map((t) => t.n),
        )
        return subtasks.map(({ id, ...subtask }, i) => {
          const record = newTask({
            ...subtask,
            planId: parent.planId,
            parentId,
            n: start + i + 1,
            kind: 'subtask',
            acceptance: '',
            squadId: parent.squadId,
            round: parent.reworks,
          })
          if (id) record.id = id
          data.tasks.set(record.id, record)
          return structuredClone(record)
        })
      },
      async listSlugs(projectId) {
        return [...data.plans.values()]
          .filter((p) => p.projectId === projectId)
          .map((p) => p.slug)
          .sort()
      },
      async findTaskByRun(runId) {
        const taskId = data.runs.get(runId)?.taskId
        const task = taskId ? data.tasks.get(taskId) : undefined
        return task ? structuredClone(task) : null
      },
      async listAssigneeIds(planId) {
        const ids = [...data.tasks.values()]
          .filter((t) => t.planId === planId && t.parentId !== null)
          .flatMap((t) => (t.assigneeId ? [t.assigneeId] : []))
        return [...new Set(ids)].sort()
      },
      async costByPlan(planIds) {
        const sums = new Map(planIds.map((id) => [id, 0]))
        for (const run of data.runs.values()) {
          const planId = run.taskId ? data.tasks.get(run.taskId)?.planId : null
          if (planId && sums.has(planId)) {
            sums.set(planId, sums.get(planId)! + run.costUsd)
          }
        }
        return sums
      },
      async listBlockingApprovals(companyId) {
        return [...data.tasks.values()]
          .filter(
            (t) =>
              data.plans.get(t.planId)?.companyId === companyId &&
              t.status === 'paused_no_approval' &&
              t.pausedApprovalId !== null,
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((t) => {
            const top = t.parentId ? data.tasks.get(t.parentId)! : t
            return {
              approvalId: t.pausedApprovalId!,
              planId: t.planId,
              projectId: data.plans.get(t.planId)!.projectId,
              task: { id: top.id, n: top.n, title: top.title },
            }
          })
      },
      async cancelOpenTasks(planId) {
        let count = 0
        for (const t of data.tasks.values()) {
          if (
            t.planId === planId &&
            !['done', 'failed', 'cancelled'].includes(t.status)
          ) {
            t.status = 'cancelled'
            count++
          }
        }
        return count
      },
      async countWaitingLeader(companyId) {
        const counts = new Map<string, number>()
        for (const t of data.tasks.values()) {
          if (
            t.status === 'waiting_leader' &&
            t.squadId !== null &&
            data.plans.get(t.planId)?.companyId === companyId
          ) {
            counts.set(t.squadId, (counts.get(t.squadId) ?? 0) + 1)
          }
        }
        return counts
      },
    },
    feed: {
      async findOrCreateGeneral(companyId, projectId) {
        return threadOnce((t) => t.generalOf === projectId, {
          companyId,
          projectId,
          generalOf: projectId,
        })
      },
      async createTaskThread(companyId, projectId, taskId) {
        return threadOnce((t) => t.taskId === taskId, {
          companyId,
          projectId,
          taskId,
        })
      },
      async listThreads(projectId) {
        const activity = (t: ThreadSummary) =>
          (t.lastPost?.createdAt ?? t.createdAt).getTime()
        return [...data.feedThreads.values()]
          .filter((t) => t.projectId === projectId)
          .map((thread): ThreadSummary => {
            const posts = data.feedPosts.filter((p) => p.threadId === thread.id)
            const last = posts.sort(byCreatedAt).at(-1)
            return {
              ...thread,
              postCount: posts.length,
              lastPost: last ? { ...last } : null,
            }
          })
          .sort((a, b) => activity(b) - activity(a))
      },
      async findThread(id) {
        const thread = data.feedThreads.get(id)
        return thread ? { ...thread } : null
      },
      async listPosts(threadId, { after, afterId, limit }) {
        const posts = data.feedPosts
          .filter((p) => p.threadId === threadId)
          .sort(byCreatedAt)
        // cursor (data, id), como no banco: os do mesmo milissegundo depois do id entram
        const isAfter = (p: PostRecord, at: Date) =>
          p.createdAt > at ||
          (afterId !== undefined &&
            p.createdAt.getTime() === at.getTime() &&
            p.id > afterId)
        const page = after
          ? posts.filter((p) => isAfter(p, after)).slice(0, limit)
          : posts.slice(-limit)
        return page.map((p) => ({ ...p }))
      },
      async createPost(post) {
        if (
          post.eventId &&
          data.feedPosts.some((p) => p.eventId === post.eventId)
        ) {
          return null
        }
        const record: PostRecord = {
          id: post.id ?? nextId('post'),
          threadId: post.threadId,
          type: post.type,
          authorKind: post.authorKind,
          authorAgentId: post.authorAgentId ?? null,
          authorUserId: post.authorUserId ?? null,
          text: post.text,
          targetSquadId: post.targetSquadId ?? null,
          approvalId: post.approvalId ?? null,
          runId: post.runId ?? null,
          eventId: post.eventId ?? null,
          createdAt: post.createdAt ?? EPOCH,
        }
        data.feedPosts.push(record)
        return { ...record }
      },
      async createMentions(rows) {
        for (const { id, createdAt, ...row } of rows) {
          // como o único (post, agente) do banco: post reenviado não repete a menção
          const repeated = data.feedMentions.some(
            (m) => m.postId === row.postId && m.agentId === row.agentId,
          )
          if (repeated) continue
          data.feedMentions.push({
            ...row,
            id: id ?? nextId('mention'),
            deliveredRunId: null,
            createdAt: createdAt ?? EPOCH,
          })
        }
      },
      async listPendingMentions() {
        return data.feedMentions
          .filter((m) => m.deliveredRunId === null)
          .sort(byCreatedAt)
          .map((m) => ({ ...m }))
      },
      async markMentionsDelivered(ids, runId) {
        let count = 0
        for (const mention of data.feedMentions) {
          if (ids.includes(mention.id) && mention.deliveredRunId === null) {
            mention.deliveredRunId = runId
            count++
          }
        }
        return count
      },
      async listOpenMentions(threadId, since) {
        return data.feedMentions
          .filter(
            (m) =>
              m.threadId === threadId &&
              m.createdAt >= since &&
              data.feedPosts.some(
                (p) => p.id === m.postId && p.authorKind === 'person',
              ),
          )
          .sort(byCreatedAt)
          .flatMap((m): OpenMention[] => {
            if (m.deliveredRunId === null) {
              return [{ agentId: m.agentId, run: null, createdAt: m.createdAt }]
            }
            const run = data.runs.get(m.deliveredRunId)
            if (run?.status !== 'queued' && run?.status !== 'running') return []
            return [
              {
                agentId: m.agentId,
                run: { id: run.id, status: run.status },
                createdAt: m.createdAt,
              },
            ]
          })
      },
      async listUnpostedReplies() {
        return [...data.runs.values()]
          .filter(
            (run) =>
              run.taskRole === 'reply' &&
              ['completed', 'failed', 'cancelled'].includes(run.status) &&
              run.threadId !== null &&
              // já respondida: o post do varredor ou a mensagem/decisão do próprio agente
              !data.feedPosts.some(
                (post) =>
                  post.eventId === `reply:${run.id}` ||
                  post.eventId === `reply-failed:${run.id}` ||
                  (post.runId === run.id &&
                    post.authorKind === 'agent' &&
                    (post.type === 'message' || post.type === 'decision')),
              ),
          )
          .sort(byCreatedAt)
          .map((run) => ({
            run: { ...run },
            answersHelpRequest: data.feedMentions.some(
              (mention) =>
                mention.deliveredRunId === run.id &&
                data.feedPosts.some(
                  (post) =>
                    post.id === mention.postId && post.type === 'help_request',
                ),
            ),
          }))
      },
    },
    approvals: {
      async create(record) {
        const created: ApprovalRecord = {
          id: record.id ?? nextId('approval'),
          companyId: record.companyId,
          projectId: record.projectId,
          type: record.type,
          status: 'pending',
          requestedByAgentId: record.requestedByAgentId,
          runId: record.runId ?? null,
          payload: structuredClone(record.payload),
          optional: record.optional ?? true,
          createdAt: record.createdAt ?? EPOCH,
          expiresAt: record.expiresAt,
          decidedByUserId: null,
          decidedAt: null,
          undoUntil: null,
          rejectReason: null,
          executedAt: null,
          failureReason: null,
          resultAgentId: null,
        }
        data.approvals.set(created.id, created)
        return structuredClone(created)
      },
      async findById(id) {
        const found = data.approvals.get(id)
        return found ? structuredClone(found) : null
      },
      async listForCompany(
        companyId,
        { projectIds, decidedSince, alsoIds = [] },
      ) {
        const since = decidedSince.getTime()
        const views = [...data.approvals.values()]
          .filter(
            (a) =>
              a.companyId === companyId &&
              (projectIds === null || projectIds.includes(a.projectId)) &&
              (a.status === 'pending' ||
                alsoIds.includes(a.id) ||
                (a.decidedAt ?? a.expiresAt).getTime() >= since),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((a): ApprovalView => {
            const agent = data.agents.get(a.requestedByAgentId)!
            const project = data.projects.get(a.projectId)!
            return {
              ...structuredClone(a),
              project: { id: project.id, name: project.name },
              requestedBy: {
                id: agent.id,
                name: agent.name,
                iconFace: agent.iconFace ?? null,
                iconScheme: agent.iconScheme ?? null,
                rank: agent.rank ?? 'recruit',
                roleId: agent.roleId ?? null,
              },
              decidedBy: a.decidedByUserId
                ? {
                    userId: a.decidedByUserId,
                    name:
                      data.userNames.get(a.decidedByUserId) ??
                      a.decidedByUserId,
                  }
                : null,
            }
          })
        return [
          ...views.filter((v) => v.status === 'pending'),
          ...views.filter((v) => v.status !== 'pending'),
        ]
      },
      async transition(id, from, patch, guard = {}) {
        const found = data.approvals.get(id)
        if (!found || !from.includes(found.status)) return null
        if (
          guard.undoUntilBefore &&
          !(found.undoUntil && found.undoUntil <= guard.undoUntilBefore)
        ) {
          return null
        }
        if (guard.runnerNotNotified && data.approvalNotifiedAt.has(id)) {
          return null
        }
        if (
          guard.undoUntilAfter &&
          !(found.undoUntil && found.undoUntil > guard.undoUntilAfter)
        ) {
          return null
        }
        if (
          guard.decidedByUserId &&
          found.decidedByUserId !== guard.decidedByUserId
        ) {
          return null
        }
        Object.assign(found, structuredClone(patch))
        return structuredClone(found)
      },
      async listDue(now) {
        const byAge = (a: ApprovalRecord, b: ApprovalRecord) =>
          a.createdAt.getTime() - b.createdAt.getTime()
        const all = [...data.approvals.values()].sort(byAge)
        return {
          expired: all
            .filter((a) => a.status === 'pending' && a.expiresAt <= now)
            .map((a) => a.id),
          toExecute: all
            .filter(
              (a) =>
                a.status === 'approved' && a.undoUntil && a.undoUntil <= now,
            )
            .map((a) => a.id),
          toNotify: all
            .filter(
              (a) =>
                a.type === 'permission' &&
                !data.approvalNotifiedAt.has(a.id) &&
                ((a.status === 'rejected' &&
                  a.undoUntil &&
                  a.undoUntil <= now) ||
                  a.status === 'expired'),
            )
            .map((a) => a.id),
        }
      },
      async markRunnerNotified(id, at) {
        const found = data.approvals.get(id)
        const settled =
          found?.status === 'executed' ||
          found?.status === 'expired' ||
          (found?.status === 'rejected' &&
            found.undoUntil !== null &&
            found.undoUntil <= at)
        if (!settled || data.approvalNotifiedAt.has(id)) return false
        data.approvalNotifiedAt.set(id, at)
        return true
      },
      async expirePendingOfRun(runId, at) {
        const ids: string[] = []
        for (const a of data.approvals.values()) {
          if (
            a.runId !== runId ||
            a.type !== 'permission' ||
            a.status !== 'pending'
          ) {
            continue
          }
          Object.assign(a, { status: 'expired', expiresAt: at })
          data.approvalNotifiedAt.set(a.id, at)
          ids.push(a.id)
        }
        return ids
      },
    },
    permissionExceptions: {
      async create({ id, createdAt, ...input }) {
        const record: PermissionExceptionRecord = {
          id: id ?? nextId('exception'),
          ...input,
          createdAt: createdAt ?? EPOCH,
        }
        data.permissionExceptions.push({
          ...record,
          revokedAt: null,
          revokedById: null,
          revokedReason: null,
        })
        return { ...record }
      },
      async listActive(agentId, projectId) {
        return data.permissionExceptions
          .filter(
            (e) =>
              e.agentId === agentId &&
              e.projectId === projectId &&
              e.revokedAt === null,
          )
          .sort(byCreatedAt)
          .map(toExceptionRecord)
      },
      async listActiveForProject(projectId) {
        return data.permissionExceptions
          .filter((e) => e.projectId === projectId && e.revokedAt === null)
          .sort(byCreatedAt)
          .map((e) => ({ ...toExceptionRecord(e), ...exceptionNames(e) }))
      },
      async listRevokedForProject(projectId, since) {
        return data.permissionExceptions
          .filter(
            (e) =>
              e.projectId === projectId &&
              e.revokedAt !== null &&
              e.revokedAt >= since,
          )
          .sort((a, b) => b.revokedAt!.getTime() - a.revokedAt!.getTime())
          .map((e) => ({
            ...toExceptionRecord(e),
            ...exceptionNames(e),
            revokedAt: e.revokedAt!,
            revokedById: e.revokedById,
            revokedReason: e.revokedReason,
          }))
      },
      async revoke(id, projectId, by, reason, at) {
        const found = data.permissionExceptions.find(
          (e) =>
            e.id === id && e.projectId === projectId && e.revokedAt === null,
        )
        if (!found) return false
        found.revokedAt = at
        found.revokedById = by
        found.revokedReason = reason
        return true
      },
    },
    spending: {
      async listLimits(companyId) {
        return data.limits
          .filter((l) => l.companyId === companyId)
          .map(({ squadId, amountUsd }) => ({ squadId, amountUsd }))
      },
      async setLimit({ companyId, squadId, amountUsd }) {
        const index = data.limits.findIndex(
          (l) => l.companyId === companyId && l.squadId === squadId,
        )
        const previousUsd = index === -1 ? null : data.limits[index]!.amountUsd
        if (amountUsd === null) {
          if (index !== -1) data.limits.splice(index, 1)
        } else if (index === -1) {
          data.limits.push({ companyId, squadId, amountUsd })
        } else {
          data.limits[index]!.amountUsd = amountUsd
        }
        return { previousUsd }
      },
      async sumByCompany(companyId, from, to) {
        return inWindow(companyId, from, to).reduce(
          (sum, r) => sum + r.costUsd,
          0,
        )
      },
      async sumBySquad(companyId, from, to) {
        const sums = new Map<string, number>()
        for (const run of inWindow(companyId, from, to)) {
          if (run.squadId) {
            sums.set(run.squadId, (sums.get(run.squadId) ?? 0) + run.costUsd)
          }
        }
        return sums
      },
      async topAgents(companyId, from, to, limit) {
        const sums = new Map<string, number>()
        for (const run of inWindow(companyId, from, to)) {
          sums.set(run.agentId, (sums.get(run.agentId) ?? 0) + run.costUsd)
        }
        return [...sums]
          .sort(([idA, a], [idB, b]) => b - a || idA.localeCompare(idB))
          .slice(0, limit)
          .map(([agentId, spentUsd]) => {
            const agent = data.agents.get(agentId)!
            return {
              agentId,
              name: agent.name,
              iconFace: agent.iconFace ?? null,
              iconScheme: agent.iconScheme ?? null,
              spentUsd,
            }
          })
      },
    },
    auditEvents: {
      // os eventos gravados não têm id nem data: o índice faz as vezes dos dois (mais novo = maior)
      async listBySubject(companyId, subjectType, subjectId, limit) {
        return audit.events
          .map((event, index) => ({ event, index }))
          .filter(
            ({ event }) =>
              event.companyId === companyId &&
              event.subjectType === subjectType &&
              event.subjectId === subjectId,
          )
          .reverse()
          .slice(0, limit)
          .map(({ event, index }) => ({
            id: `audit-${index}`,
            actorType: event.actorType,
            actorId: event.actorId ?? null,
            action: event.action,
            outcome: event.outcome,
            metadata: event.metadata ?? null,
            createdAt: new Date(EPOCH.getTime() + index * 60_000),
          }))
      },
    },
    runEvents: {
      async insertIgnoringDuplicate(event) {
        if (data.runEvents.has(event.id)) return false
        data.runEvents.set(event.id, {
          ...event,
          createdAt: event.createdAt ?? EPOCH,
        })
        return true
      },
      async listAfter(runId, seq) {
        return [...data.runEvents.values()]
          .filter((e) => e.runId === runId && e.seq > seq)
          .sort((a, b) => a.seq - b.seq)
      },
      async deleteByRun(runId, keepId) {
        let count = 0
        for (const [id, event] of data.runEvents) {
          if (event.runId === runId && event.seq >= 0 && id !== keepId) {
            data.runEvents.delete(id)
            count++
          }
        }
        return count
      },
      async latestActivity(runIds) {
        const activity = new Map<string, { summary: string | null; at: Date }>()
        const events = [...data.runEvents.values()]
          .filter(
            (e) =>
              runIds.includes(e.runId) &&
              e.seq >= 0 &&
              (e.type === 'run.tool' || e.type === 'run.started'),
          )
          .sort(
            // como no Postgres: seq, depois a data e o id
            (a, b) =>
              a.seq - b.seq ||
              a.createdAt.getTime() - b.createdAt.getTime() ||
              a.id.localeCompare(b.id),
          )
        // a última por seq vence
        for (const e of events) {
          activity.set(e.runId, {
            summary:
              e.type === 'run.tool'
                ? (e.payload as { summary: string }).summary
                : null,
            at: e.createdAt,
          })
        }
        return activity
      },
    },
  }

  return { ...repositories, data }
}

export type InMemoryAgentRepositories = ReturnType<
  typeof createInMemoryAgentRepositories
>
