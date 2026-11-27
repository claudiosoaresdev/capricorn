import type {
  AgentRecord,
  ChatMessageRecord,
  ChatRecord,
  CloudCommandRecord,
  ProjectRecord,
  ProjectRunnerRecord,
  RunEventRecord,
  RunnerRecord,
  RunRecord,
} from '@capricorn/database'

import type { AgentRepositories } from '../application/ports/outbound/agent-repositories.port.js'

const EPOCH = new Date('2026-01-01T00:00:00Z')

/** Repositórios dos agentes em memória, com os dados expostos para os specs conferirem. */
export function createInMemoryAgentRepositories() {
  let sequence = 0
  const nextId = (prefix: string) => `${prefix}-${++sequence}`
  const data = {
    projects: new Map<string, ProjectRecord>(),
    agents: new Map<string, AgentRecord>(),
    runners: new Map<string, RunnerRecord>(),
    projectRunners: new Map<string, ProjectRunnerRecord>(),
    commands: new Map<string, CloudCommandRecord & { ackedAt: Date | null }>(),
    chats: new Map<string, ChatRecord>(),
    messages: [] as ChatMessageRecord[],
    runs: new Map<string, RunRecord>(),
    runEvents: new Map<string, RunEventRecord>(),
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
        return { ...record }
      },
      async findManyByIds(ids) {
        return ids.flatMap((id) => {
          const project = data.projects.get(id)
          return project ? [{ ...project }] : []
        })
      },
    },
    agents: {
      async findById(id) {
        const agent = data.agents.get(id)
        return agent ? { ...agent } : null
      },
      async countByCompany(companyId) {
        return [...data.agents.values()].filter(
          (a) => a.companyId === companyId,
        ).length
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
          if (event.runId === runId && id !== keepId) {
            data.runEvents.delete(id)
            count++
          }
        }
        return count
      },
    },
  }

  return { ...repositories, data }
}

export type InMemoryAgentRepositories = ReturnType<
  typeof createInMemoryAgentRepositories
>
