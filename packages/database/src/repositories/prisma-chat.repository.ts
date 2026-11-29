import type {
  ChatMessage as ChatMessageRow,
  Prisma,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

export type ChatMessageRoleName = 'person' | 'agent'
export type ChatMessageStatusName = 'queued' | 'delivered' | 'done' | 'failed'

export type ChatRecord = {
  id: string
  companyId: string
  projectId: string
  agentId: string
  userId: string
  createdAt: Date
}

export type ChatMessageRecord = {
  id: string
  chatId: string
  role: ChatMessageRoleName
  text: string
  status: ChatMessageStatusName
  runId: string | null
  createdAt: Date
}

export type NewChatMessage = {
  id?: string
  chatId: string
  role: ChatMessageRoleName
  text: string
  status: ChatMessageStatusName
  runId?: string
  createdAt?: Date
}

export type ChatKey = {
  projectId: string
  agentId: string
  userId: string
}

/** Um chat do agente no histórico da ficha: projeto, pessoa e a última mensagem. */
export type AgentChatSummary = {
  chatId: string
  projectId: string
  projectName: string
  userId: string
  userName: string
  lastMessage: string
  at: Date
}

export interface ChatRepository {
  findOrCreate(key: ChatKey & { companyId: string }): Promise<ChatRecord>
  /** O chat de (projeto, agente, pessoa), sem criar; `null` se a pessoa nunca escreveu. */
  findByKey(key: ChatKey): Promise<ChatRecord | null>
  findById(id: string): Promise<ChatRecord | null>
  /**
   * Os chats do agente que têm mensagem, da última mensagem mais nova para a mais antiga, até
   * `limit`. Com `projectIds`, só os desses projetos.
   */
  listByAgent(
    agentId: string,
    options: { projectIds?: readonly string[]; limit: number },
  ): Promise<AgentChatSummary[]>
}

export interface ChatMessageRepository {
  create(message: NewChatMessage): Promise<ChatMessageRecord>
  /** As últimas `limit` mensagens, da mais antiga para a mais nova. */
  listByChat(chatId: string, limit: number): Promise<ChatMessageRecord[]>
  updateStatus(
    id: string,
    status: ChatMessageStatusName,
    runId?: string,
  ): Promise<void>
  /** Muda o status das mensagens de `role` ligadas à execução `runId`. */
  updateStatusByRun(
    runId: string,
    role: ChatMessageRoleName,
    status: ChatMessageStatusName,
  ): Promise<void>
}

export type PrismaChatRepositories = {
  chats: ChatRepository
  chatMessages: ChatMessageRepository
}

function toMessage(row: ChatMessageRow): ChatMessageRecord {
  return {
    id: row.id,
    chatId: row.chatId,
    role: fromPrismaEnum(row.role),
    text: row.text,
    status: fromPrismaEnum(row.status),
    runId: row.runId,
    createdAt: row.createdAt,
  }
}

export function createPrismaChatRepositories(
  prisma: Prisma.TransactionClient,
): PrismaChatRepositories {
  return {
    chats: {
      async findOrCreate(key) {
        const { companyId, ...unique } = key
        return prisma.chat.upsert({
          where: { projectId_agentId_userId: unique },
          create: key,
          // no-op: só para o upsert devolver a linha existente sem corrida
          update: { companyId },
        })
      },
      async findByKey(key) {
        return prisma.chat.findUnique({
          where: { projectId_agentId_userId: key },
        })
      },
      async findById(id) {
        return prisma.chat.findUnique({ where: { id } })
      },
      async listByAgent(agentId, { projectIds, limit }) {
        // um chat por (projeto, pessoa): poucos por agente, a ordem pela última mensagem é aqui
        const rows = await prisma.chat.findMany({
          where: {
            agentId,
            messages: { some: {} },
            ...(projectIds && { projectId: { in: [...projectIds] } }),
          },
          select: {
            id: true,
            projectId: true,
            userId: true,
            project: { select: { name: true } },
            user: { select: { name: true } },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { text: true, createdAt: true },
            },
          },
        })
        return rows
          .map((row) => {
            const [last] = row.messages as [(typeof row.messages)[number]]
            return {
              chatId: row.id,
              projectId: row.projectId,
              projectName: row.project.name,
              userId: row.userId,
              userName: row.user.name,
              lastMessage: last.text,
              at: last.createdAt,
            }
          })
          .sort((a, b) => b.at.getTime() - a.at.getTime())
          .slice(0, limit)
      },
    },
    chatMessages: {
      async create(message) {
        const row = await prisma.chatMessage.create({
          data: {
            ...message,
            role: toPrismaEnum(message.role),
            status: toPrismaEnum(message.status),
          },
        })
        return toMessage(row)
      },
      async listByChat(chatId, limit) {
        const rows = await prisma.chatMessage.findMany({
          where: { chatId },
          orderBy: { createdAt: 'desc' },
          take: limit,
        })
        return rows.reverse().map(toMessage)
      },
      async updateStatus(id, status, runId) {
        await prisma.chatMessage.update({
          where: { id },
          data: { status: toPrismaEnum(status), ...(runId && { runId }) },
        })
      },
      async updateStatusByRun(runId, role, status) {
        await prisma.chatMessage.updateMany({
          where: { runId, role: toPrismaEnum(role) },
          data: { status: toPrismaEnum(status) },
        })
      },
    },
  }
}
