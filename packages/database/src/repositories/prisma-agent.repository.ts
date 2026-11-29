import {
  type MemoryProfile,
  memoryProfileSchema,
  nameKey,
  type Personality,
  personalitySchema,
  type Sector,
} from '@capricorn/agents'

import type { Prisma, PrismaClient, Rank } from '../generated/client.ts'
import { fromPrismaEnum } from './enum-mapping.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'
import { isUniqueViolation } from './unique-violation.ts'

const AGENT_NAME_UNIQUE = 'Agent_companyId_nameKey_key'
const SQUAD_NAME_UNIQUE = 'Squad_companyId_name_key'

/** Já existe um agente com esse nome (pelo `nameKey`) na empresa. */
export class NameTakenError extends Error {
  constructor() {
    super('Já existe um agente com esse nome na empresa.')
    this.name = 'NameTakenError'
  }
}

/** Já existe um squad com esse nome na empresa. */
export class SquadNameTakenError extends Error {
  constructor() {
    super('Já existe um squad com esse nome na empresa.')
    this.name = 'SquadNameTakenError'
  }
}

export type AgentRecord = {
  id: string
  companyId: string
  name: string
}

export type AgentRankName = Lowercase<Rank>

/** Ficha completa do agente, com o nome do squad e o setor da equipe do squad. */
export type AgentDetailRecord = {
  id: string
  companyId: string
  name: string
  nameKey: string
  rank: AgentRankName
  rankLocked: boolean
  iconFace: number | null
  iconScheme: 'a' | 'b' | null
  sector: Sector | null
  roleId: string | null
  personality: Personality | null
  modelId: string | null
  workModelId: string | null
  squadId: string | null
  squadName: string | null
  teamSector: Sector | null
  hiredAt: Date
  hiredByUserId: string | null
  memoryProfile: MemoryProfile | null
  memoryProfileUpdatedAt: Date | null
}

export type HireAgentInput = {
  id: string
  companyId: string
  name: string
  iconFace: number
  iconScheme: 'a' | 'b'
  sector: Sector
  roleId: string
  personality: Personality
  modelId: string
  workModelId: string
  /** `null`: contratado pelo sistema (pedido do Sua vez aprovado e executado). */
  hiredByUserId: string | null
  hiredAt: Date
  /** Squad existente (`id`) ou um novo, criado na mesma transação (`newName`). */
  squad: { id: string } | { newName: string }
}

export type AgentPatch = {
  name?: string
  personality?: Personality
  modelId?: string
  workModelId?: string
}

export interface AgentRepository {
  findById(id: string): Promise<AgentRecord | null>
  /** Quantos agentes a empresa tem (os que param quando o computador do projeto está desligado). */
  countByCompany(companyId: string): Promise<number>
  /** Os `nameKey` usados na empresa, para o sorteio não repetir nome. */
  listNameKeys(companyId: string): Promise<string[]>
  findDetail(id: string): Promise<AgentDetailRecord | null>
  /**
   * Contrata numa transação: cria a equipe do setor se faltar e o squad novo se pedido, depois o
   * agente (rank recruta). Nome em uso → `NameTakenError`; squad novo com nome em uso →
   * `SquadNameTakenError`. Em qualquer erro nada fica gravado.
   */
  hire(input: HireAgentInput): Promise<{
    id: string
    name: string
    squadId: string
  }>
  /** Muda o que veio no patch; renomear recalcula o `nameKey` (nome em uso → `NameTakenError`). */
  update(id: string, patch: AgentPatch): Promise<void>
  /** Grava o perfil inteiro da memória e quando ele mudou. */
  updateMemoryProfile(
    id: string,
    profile: MemoryProfile,
    at: Date,
  ): Promise<void>
}

export type PrismaAgentRepository = {
  agents: AgentRepository
}

const detailInclude = {
  squad: { select: { name: true, team: { select: { sector: true } } } },
} satisfies Prisma.AgentInclude

type DetailRow = Prisma.AgentGetPayload<{ include: typeof detailInclude }>

function toDetail(row: DetailRow): AgentDetailRecord {
  const personality = personalitySchema.safeParse(row.personality)
  const profile = memoryProfileSchema.safeParse(row.memoryProfile)
  return {
    id: row.id,
    companyId: row.companyId,
    name: row.name,
    nameKey: row.nameKey,
    rank: fromPrismaEnum(row.rank),
    rankLocked: row.rankLocked,
    iconFace: row.iconFace,
    iconScheme: row.iconScheme as AgentDetailRecord['iconScheme'],
    sector: row.sector as Sector | null,
    roleId: row.roleId,
    personality: personality.success ? personality.data : null,
    modelId: row.modelId,
    workModelId: row.workModelId,
    squadId: row.squadId,
    squadName: row.squad?.name ?? null,
    teamSector: (row.squad?.team.sector ?? null) as Sector | null,
    hiredAt: row.hiredAt,
    hiredByUserId: row.hiredByUserId,
    memoryProfile: profile.success ? profile.data : null,
    memoryProfileUpdatedAt: row.memoryProfileUpdatedAt,
  }
}

/** `Personality` é interface (sem index signature): a cópia vira um objeto JSON para o Prisma. */
const personalityJson = (value: Personality): Prisma.InputJsonObject => ({
  ...value,
})

/** Roda `write` e troca a violação do índice `constraint` por `error()`. */
async function translating<T>(
  write: Promise<T>,
  constraint: string,
  error: () => Error,
): Promise<T> {
  try {
    return await write
  } catch (cause) {
    throw isUniqueViolation(cause, constraint) ? error() : cause
  }
}

async function squadIdFor(
  tx: Prisma.TransactionClient,
  input: HireAgentInput,
): Promise<string> {
  if ('id' in input.squad) return input.squad.id
  const team = await tx.team.upsert({
    where: {
      companyId_sector: { companyId: input.companyId, sector: input.sector },
    },
    create: { companyId: input.companyId, sector: input.sector },
    // no-op: só para o upsert devolver a linha existente sem corrida
    update: { sector: input.sector },
  })
  const squad = await translating(
    tx.squad.create({
      data: {
        companyId: input.companyId,
        teamId: team.id,
        name: input.squad.newName,
        createdByUserId: input.hiredByUserId,
      },
    }),
    SQUAD_NAME_UNIQUE,
    () => new SquadNameTakenError(),
  )
  return squad.id
}

export function createPrismaAgentRepository(
  prisma: PrismaClient,
): PrismaAgentRepository {
  return {
    agents: {
      async findById(id) {
        return prisma.agent.findUnique({
          where: { id },
          select: { id: true, companyId: true, name: true },
        })
      },
      async countByCompany(companyId) {
        return prisma.agent.count({ where: { companyId } })
      },
      async listNameKeys(companyId) {
        const rows = await prisma.agent.findMany({
          where: { companyId },
          select: { nameKey: true },
        })
        return rows.map((row) => row.nameKey)
      },
      async findDetail(id) {
        const row = await prisma.agent.findUnique({
          where: { id },
          include: detailInclude,
        })
        return row ? toDetail(row) : null
      },
      async hire(input) {
        return prisma.$transaction(async (tx) => {
          const squadId = await squadIdFor(tx, input)
          const agent = await translating(
            tx.agent.create({
              data: {
                id: input.id,
                companyId: input.companyId,
                name: input.name.trim(),
                nameKey: nameKey(input.name),
                rank: 'RECRUIT',
                iconFace: input.iconFace,
                iconScheme: input.iconScheme,
                sector: input.sector,
                roleId: input.roleId,
                personality: personalityJson(input.personality),
                modelId: input.modelId,
                workModelId: input.workModelId,
                squadId,
                hiredAt: input.hiredAt,
                hiredByUserId: input.hiredByUserId,
              },
            }),
            AGENT_NAME_UNIQUE,
            () => new NameTakenError(),
          )
          return { id: agent.id, name: agent.name, squadId }
        }, INTERACTIVE_TRANSACTION)
      },
      async update(id, patch) {
        const { name, personality, ...models } = patch
        await translating(
          prisma.agent.update({
            where: { id },
            data: {
              ...models,
              ...(personality && { personality: personalityJson(personality) }),
              ...(name !== undefined && {
                name: name.trim(),
                nameKey: nameKey(name),
              }),
            },
          }),
          AGENT_NAME_UNIQUE,
          () => new NameTakenError(),
        )
      },
      ...createPrismaAgentMemoryRepository(prisma).agents,
    },
  }
}

/** Só a gravação do perfil da memória: também roda dentro de uma transação (`transaction`). */
export type PrismaAgentMemoryRepository = {
  agents: Pick<AgentRepository, 'updateMemoryProfile'>
}

export function createPrismaAgentMemoryRepository(
  prisma: Prisma.TransactionClient,
): PrismaAgentMemoryRepository {
  return {
    agents: {
      async updateMemoryProfile(id, profile, at) {
        await prisma.agent.update({
          where: { id },
          data: { memoryProfile: profile, memoryProfileUpdatedAt: at },
        })
      },
    },
  }
}
