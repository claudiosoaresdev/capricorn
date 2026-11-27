import { z } from 'zod'

/** Um pedido do Sua vez expira em 24h sem resposta. */
export const APPROVAL_TTL_MS = 86_400_000
/** A partir de 20h o pedido avisa que está perto de expirar. */
export const APPROVAL_WARN_MS = 72_000_000
/** Janela para desfazer uma aprovação antes de ela ser executada. */
export const UNDO_WINDOW_MS = 30_000

export const APPROVAL_TYPES = [
  'permission',
  'hire',
  'skill_share',
  'publish',
  'spend',
] as const
export type ApprovalType = (typeof APPROVAL_TYPES)[number]

export const APPROVAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'expired',
  'executed',
  'failed',
] as const
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number]

export const HIRE_REASON_MAX_CHARS = 500
export const SQUAD_NAME_MAX_CHARS = 40

/** Pedido de contratação: a função, o squad (existente ou novo) e o motivo. */
export const hireProposalSchema = z.object({
  roleId: z.string().min(1),
  squad: z.union([
    z.object({ id: z.string().min(1) }),
    z.object({ newName: z.string().trim().min(1).max(SQUAD_NAME_MAX_CHARS) }),
  ]),
  reason: z.string().trim().min(1).max(HIRE_REASON_MAX_CHARS),
})
export type HireProposal = z.infer<typeof hireProposalSchema>
