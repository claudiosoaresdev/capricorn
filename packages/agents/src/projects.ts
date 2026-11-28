import { z } from 'zod'

/** Prazo do pedido `pick`: a pessoa leva tempo escolhendo a pasta no seletor do sistema. */
export const RUNNER_PICK_TTL_MS = 300_000
/** Prazo dos pedidos `inspect` e `link`. */
export const RUNNER_REQUEST_TTL_MS = 30_000
/** De quanto em quanto a web consulta o pedido. */
export const RUNNER_REQUEST_POLL_MS = 1_000

export const RUNNER_REQUEST_KINDS = ['pick', 'inspect', 'link'] as const
export type RunnerRequestKind = (typeof RUNNER_REQUEST_KINDS)[number]

export const runnerRequestTtlMs = (kind: RunnerRequestKind): number =>
  kind === 'pick' ? RUNNER_PICK_TTL_MS : RUNNER_REQUEST_TTL_MS

export const RUNNER_REQUEST_STATUSES = [
  'pending',
  'done',
  'failed',
  'expired',
] as const
export type RunnerRequestStatus = (typeof RUNNER_REQUEST_STATUSES)[number]

/** O que o runner leu da pasta escolhida (resposta do `folder.inspect`). */
export const folderInspectionSchema = z.object({
  path: z.string(),
  name: z.string(),
  readable: z.boolean(),
  git: z
    .object({
      branch: z.string(),
      remote: z.string().nullable(),
      changed: z.number().int().min(0),
    })
    .nullable(),
  stack: z.array(z.string()).max(8),
  monorepo: z
    .object({
      tool: z.enum(['turbo', 'nx', 'pnpm', 'npm']),
      packages: z.number().int().min(0),
    })
    .nullable(),
  commands: z.array(z.string()).max(8),
  rules: z.array(z.string()),
  featureDocs: z.boolean(),
  secrets: z.array(z.string()),
  existingProjectId: z.string().nullable(),
})
export type FolderInspection = z.infer<typeof folderInspectionSchema>

/** Resposta do `folder.pick`: `path: null` quando a pessoa fecha o seletor sem escolher. */
export const pickResultSchema = z.object({ path: z.string().nullable() })
export const linkResultSchema = z.object({})

/** Mesmos nomes do enum `AgentAction` do banco. */
export const PERMISSION_ACTIONS = [
  'READ',
  'EDIT',
  'RUN_COMMAND',
  'PUSH',
] as const
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]

export const PERMISSION_LEVELS = ['allow', 'ask', 'deny'] as const
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number]

const permissionLevelSchema = z.enum(PERMISSION_LEVELS)
const rankPermissionsSchema = z.object({
  READ: permissionLevelSchema,
  EDIT: permissionLevelSchema,
  RUN_COMMAND: permissionLevelSchema,
  PUSH: permissionLevelSchema,
})

/** Permissões do projeto: patente → ação → nível. */
export const projectPermissionsSchema = z.object({
  RECRUIT: rankPermissionsSchema,
  OPERATOR: rankPermissionsSchema,
  SPECIALIST: rankPermissionsSchema,
  ELITE: rankPermissionsSchema,
  LEGEND: rankPermissionsSchema,
})
export type ProjectPermissions = z.infer<typeof projectPermissionsSchema>

export const DEFAULT_PROJECT_PERMISSIONS: ProjectPermissions = {
  RECRUIT: { READ: 'allow', EDIT: 'deny', RUN_COMMAND: 'deny', PUSH: 'deny' },
  OPERATOR: { READ: 'allow', EDIT: 'allow', RUN_COMMAND: 'ask', PUSH: 'deny' },
  SPECIALIST: {
    READ: 'allow',
    EDIT: 'allow',
    RUN_COMMAND: 'allow',
    PUSH: 'ask',
  },
  ELITE: { READ: 'allow', EDIT: 'allow', RUN_COMMAND: 'allow', PUSH: 'allow' },
  LEGEND: { READ: 'allow', EDIT: 'allow', RUN_COMMAND: 'allow', PUSH: 'allow' },
}

const NEXT_LEVEL: Record<PermissionLevel, PermissionLevel> = {
  allow: 'ask',
  ask: 'deny',
  deny: 'allow',
}

/** Ordem do clique na matriz: permitir → perguntar → negar → permitir. */
export const nextPermissionLevel = (level: PermissionLevel): PermissionLevel =>
  NEXT_LEVEL[level]
