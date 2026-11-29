import type { ApprovalItem } from '@/lib/api/types'

/** Dados de teste do Sua vez: pedido de contratação da Capri. */
export const hireApproval = (
  over: Partial<ApprovalItem> = {},
): ApprovalItem => ({
  id: 'ap1',
  type: 'hire',
  status: 'pending',
  optional: true,
  project: { id: 'p1', name: 'web-app' },
  requestedBy: {
    agentId: 'capri',
    name: 'Capri',
    iconFace: 1,
    iconScheme: 'a',
    rank: 'legend',
    roleTitle: 'Diretoria',
  },
  hire: {
    name: 'Iara',
    iconFace: 3,
    iconScheme: 'b',
    roleTitle: 'Estrategista de campanha',
    sector: 'marketing',
    squadName: 'Squad Lançamentos',
    personality: {
      tone: 'warm',
      pace: 'concise',
      stance: 'cautious',
      reporting: 'bullets',
      blurb: 'Fala com calma e manda o resumo em tópicos.',
    },
    reportSample: '• Feito: briefing.',
    reason: 'O plano de dezembro precisa de alguém no briefing.',
    modelId: 'haiku-5.5',
  },
  canAlways: false,
  createdAt: '2026-11-27T21:32:00.000Z',
  expiresAt: '2026-11-28T21:32:00.000Z',
  approvers: [
    { userId: 'u1', name: 'Ana', role: 'owner' },
    { userId: 'u2', name: 'Bruno Lima', role: 'member' },
  ],
  ...over,
})

/** Dados de teste do Sua vez: Rook (Especialista) pede para rodar `git push`. */
export const permissionApproval = (
  over: Partial<ApprovalItem> = {},
): ApprovalItem => ({
  ...hireApproval(),
  id: 'ap1',
  type: 'permission',
  optional: false,
  requestedBy: {
    agentId: 'rook',
    name: 'Rook',
    iconFace: 2,
    iconScheme: 'b',
    rank: 'specialist',
    roleTitle: 'Engenheiro de software',
  },
  hire: undefined,
  permission: {
    action: 'PUSH',
    toolName: 'Bash',
    command: 'git push origin docs/dark-mode',
    path: null,
    always: false,
  },
  canAlways: true,
  ...over,
})

/**
 * Pedido de permissão que expirou e pausou o passo do plano (Paper "Expirado ·
 * Pausado Sem aprovação"): Rook pediu `git push` ontem 18h32 e ninguém decidiu até hoje 18h32.
 */
export const blockingApproval = (
  over: Partial<ApprovalItem> = {},
): ApprovalItem =>
  permissionApproval({
    status: 'expired',
    state: 'expired_blocking',
    createdAt: '2026-11-26T21:32:00.000Z',
    expiresAt: '2026-11-27T21:32:00.000Z',
    task: { planId: 'pl1', taskId: 't2', n: 2, title: 'Busca em português' },
    ...over,
  })
