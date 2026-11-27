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

export interface ChatRepository {
  findOrCreate(key: {
    companyId: string
    projectId: string
    agentId: string
    userId: string
  }): Promise<ChatRecord>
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
