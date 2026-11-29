import {
  type ApprovalStatus,
  type ApprovalType,
  findCatalogRole,
  type FlowAction,
  type Personality,
  type Sector,
} from '@capricorn/agents'
import { AuthError, type MembershipRepository } from '@capricorn/auth'
import type { PersonAbility, PersonContext, Role } from '@capricorn/authz'
import type {
  AgentRankName,
  AgentRoleRepository,
  ApprovalRecord,
  ApprovalRepository,
  ApprovalView,
  BlockingApproval,
  PlanRepository,
  ProjectRepository,
} from '@capricorn/database'
import { agentIconFor } from '@capricorn/design-tokens'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import { ROLE_FALLBACK_TITLE } from '../services/agent-brief.js'
import type { PermissionApprovalPayload } from '../services/agent-permissions.js'
import type { HireApprovalPayload } from '../services/hire-candidate.js'
import type { PersonNames } from './agent-detail.js'

/** O Sua vez mostra, além dos pendentes, o que foi decidido (ou expirou) nas últimas 24 h. */
const DECIDED_WINDOW_MS = 86_400_000

export const PROJECT_NOT_FOUND_MESSAGE = 'Projeto não encontrado.'

export const APPROVAL_NOT_FOUND_MESSAGE = 'Pedido não encontrado.'

export interface ApprovalApprover {
  userId: string
  name: string
  role: Role
}

/** Um pedido do Sua vez como a tela vê (datas em ISO). */
export interface ApprovalItem {
  id: string
  type: ApprovalType
  status: ApprovalStatus
  optional: boolean
  project: { id: string; name: string }
  requestedBy: {
    agentId: string
    name: string
    iconFace: number
    iconScheme: 'a' | 'b'
    rank: AgentRankName
    roleTitle: string
  }
  /** Só nos pedidos de contratação: o candidato, a função, o squad e o motivo. */
  hire?: {
    name: string
    iconFace: number
    iconScheme: 'a' | 'b'
    roleTitle: string
    sector: Sector
    squadName: string
    personality: Personality
    reportSample: string
    reason: string
    modelId: string
  }
  /** Só nos pedidos de permissão: a ação, a ferramenta e o que ela ia fazer. */
  permission?: {
    action: FlowAction
    toolName: string
    command: string | null
    path: string | null
    /** "Sempre para {agente} neste projeto" marcado na aprovação. */
    always: boolean
  }
  /** Quem vê pode marcar "Sempre para" (pedido de permissão, Dono ou Admin). */
  canAlways: boolean
  createdAt: string
  expiresAt: string
  decidedBy?: { userId: string; name: string }
  decidedAt?: string
  undoUntil?: string
  rejectReason?: string
  failureReason?: string
  /** Contratação executada: o agente que entrou (link para a ficha). */
  hiredAgentId?: string
  /** Quem pode decidir: Dono e Admins da empresa e os Membros do projeto do pedido. */
  approvers: ApprovalApprover[]
  /**
   * `expired_blocking`: a permissão expirou e segura um passo de plano ("Pausado · Sem
   * aprovação") até alguém retomar; fica na fila (e na contagem) mesmo depois de 24 h.
   */
  state?: 'expired_blocking'
  /** Só no `expired_blocking`: a tarefa de cima do passo pausado (para retomar e ver o feed). */
  task?: { planId: string; taskId: string; n: number; title: string }
}

export interface ApprovalListView {
  items: ApprovalItem[]
  pendingCount: number
}

export interface ListApprovalsDeps {
  readonly approvals: Pick<ApprovalRepository, 'listForCompany'>
  readonly plans: Pick<PlanRepository, 'listBlockingApprovals'>
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly memberships: Pick<MembershipRepository, 'listByCompany'>
  readonly users: PersonNames
  readonly clock: ClockPort
}

export interface ListApprovalsInput {
  readonly person: PersonContext
  readonly ability: PersonAbility
  readonly companyId: string
  /** Só os pedidos deste projeto. Fora do alcance da pessoa (ou da empresa) → 404. */
  readonly projectId?: string | undefined
}

/** Pessoas da empresa que podem decidir algum pedido (Dono, Admin ou Membro de projeto). */
export type Decider = ApprovalApprover & { projectIds: readonly string[] }

/**
 * O Sua vez (spec 14.1): pedidos pendentes e os decididos nas últimas 24 h, pendentes primeiro.
 * Logo depois deles, as permissões expiradas que seguram um passo de plano (`expired_blocking`,
 * com a tarefa), que contam como pendentes até alguém retomar; os outros expirados seguem como
 * hoje. Dono e Admin veem todos os projetos da empresa; Membro, só os dele.
 */
export class ListApprovals {
  constructor(private readonly deps: ListApprovalsDeps) {}

  async execute(input: ListApprovalsInput): Promise<ApprovalListView> {
    const projectIds = await this.reach(input)
    const now = this.deps.clock.now()
    const blocking = new Map(
      (await this.deps.plans.listBlockingApprovals(input.companyId)).map(
        (b) => [b.approvalId, b],
      ),
    )
    const views = await this.deps.approvals.listForCompany(input.companyId, {
      projectIds,
      decidedSince: new Date(now.getTime() - DECIDED_WINDOW_MS),
      alsoIds: [...blocking.keys()],
    })
    const presented = await presentApprovals(
      this.deps,
      input.companyId,
      views,
      input.ability.can('create', 'PermissionException'),
    )
    const items = presented.map((item) => withBlocking(item, blocking))
    const waiting = (item: ApprovalItem) =>
      item.status === 'pending' || item.state === 'expired_blocking'
    return {
      items: [
        ...items.filter((item) => item.status === 'pending'),
        ...items.filter((item) => item.state === 'expired_blocking'),
        ...items.filter((item) => !waiting(item)),
      ],
      pendingCount: items.filter(waiting).length,
    }
  }

  /** Os projetos que a pessoa vê (`null` = todos da empresa), já com o filtro de `projectId`. */
  private async reach(
    input: ListApprovalsInput,
  ): Promise<readonly string[] | null> {
    const { person, projectId } = input
    const all = person.role !== 'member'
    if (projectId === undefined) return all ? null : person.projectIds
    const visible = all
      ? (await this.deps.projects.findManyByIds([projectId])).some(
          (project) => project.companyId === input.companyId,
        )
      : person.projectIds.includes(projectId)
    if (!visible) throw new AuthError('not_found', PROJECT_NOT_FOUND_MESSAGE)
    return [projectId]
  }
}

/** O pedido que segura um passo de plano ganha o estado e a tarefa. */
function withBlocking(
  item: ApprovalItem,
  blocking: ReadonlyMap<string, BlockingApproval>,
): ApprovalItem {
  const found = blocking.get(item.id)
  if (!found) return item
  return {
    ...item,
    state: 'expired_blocking',
    task: {
      planId: found.planId,
      taskId: found.task.id,
      n: found.task.n,
      title: found.task.title,
    },
  }
}

/** O que monta os itens da tela: quem decide (pessoas da empresa) e os títulos das funções. */
export type ApprovalItemDeps = Pick<
  ListApprovalsDeps,
  'approvals' | 'agentRoles' | 'memberships' | 'users'
>

/**
 * Os pedidos lidos do banco como a tela vê, na mesma ordem. `canGrant`: quem vê pode conceder
 * exceção (`create PermissionException`), e então marcar "Sempre para" nas permissões.
 */
export async function presentApprovals(
  deps: ApprovalItemDeps,
  companyId: string,
  views: readonly ApprovalView[],
  canGrant: boolean,
): Promise<ApprovalItem[]> {
  const deciders = await decidersOf(deps, companyId)
  const roleTitles = new Map<string, string>()
  const items: ApprovalItem[] = []
  for (const view of views) {
    const roleTitle = await roleTitleOf(
      deps.agentRoles,
      companyId,
      view.requestedBy.roleId,
      roleTitles,
    )
    items.push(toApprovalItem(view, roleTitle, deciders, canGrant))
  }
  return items
}

/**
 * Um pedido recém-gravado como a tela vê (decidir e desfazer devolvem o item atualizado). A
 * leitura é a da listagem: pendente sempre vem; decidido agora vem por `decidedAt`.
 */
export async function loadApprovalItem(
  deps: ApprovalItemDeps,
  record: ApprovalRecord,
  canGrant: boolean,
): Promise<ApprovalItem> {
  const views = await deps.approvals.listForCompany(record.companyId, {
    projectIds: [record.projectId],
    decidedSince: record.decidedAt ?? record.createdAt,
  })
  const view = views.find((v) => v.id === record.id)
  if (!view) throw new AuthError('not_found', APPROVAL_NOT_FOUND_MESSAGE)
  const [item] = await presentApprovals(
    deps,
    record.companyId,
    [view],
    canGrant,
  )
  return item!
}

async function decidersOf(
  deps: Pick<ApprovalItemDeps, 'memberships' | 'users'>,
  companyId: string,
): Promise<Decider[]> {
  const deciders: Decider[] = []
  for (const membership of await deps.memberships.listByCompany(companyId)) {
    const user = await deps.users.findById(membership.userId)
    if (!user) continue
    deciders.push({
      userId: membership.userId,
      name: user.name,
      role: membership.role,
      projectIds: membership.projectIds,
    })
  }
  return deciders
}

/** Título da função de quem pediu (catálogo ou desta empresa); sem ela, o genérico. */
async function roleTitleOf(
  agentRoles: ApprovalItemDeps['agentRoles'],
  companyId: string,
  roleId: string | null,
  cache: Map<string, string>,
): Promise<string> {
  if (roleId === null) return ROLE_FALLBACK_TITLE
  const cached = cache.get(roleId)
  if (cached !== undefined) return cached
  const role = findCatalogRole(roleId) ?? (await agentRoles.findById(roleId))
  const title =
    role && (!('companyId' in role) || role.companyId === companyId)
      ? role.title
      : ROLE_FALLBACK_TITLE
  cache.set(roleId, title)
  return title
}

function hireOf(view: ApprovalView): ApprovalItem['hire'] {
  const { proposal, candidate, role, squadName } =
    view.payload as HireApprovalPayload
  return {
    name: candidate.name,
    iconFace: candidate.iconFace,
    iconScheme: candidate.iconScheme,
    roleTitle: role.title,
    sector: role.sector,
    squadName,
    personality: candidate.personality,
    reportSample: candidate.reportSample,
    reason: proposal.reason,
    modelId: candidate.modelId,
  }
}

function permissionOf(view: ApprovalView): ApprovalItem['permission'] {
  const { action, toolName, command, path, always } =
    view.payload as PermissionApprovalPayload
  return { action, toolName, command, path, always: always === true }
}

/** Monta o item da tela a partir do pedido lido do banco (reusado por quem decide). */
export function toApprovalItem(
  view: ApprovalView,
  roleTitle: string,
  deciders: readonly Decider[],
  canGrant: boolean,
): ApprovalItem {
  const { requestedBy } = view
  const icon =
    requestedBy.iconFace !== null && requestedBy.iconScheme !== null
      ? {
          face: requestedBy.iconFace,
          scheme: requestedBy.iconScheme as 'a' | 'b',
        }
      : agentIconFor(requestedBy.id)
  return {
    id: view.id,
    type: view.type,
    status: view.status,
    optional: view.optional,
    project: view.project,
    requestedBy: {
      agentId: requestedBy.id,
      name: requestedBy.name,
      iconFace: icon.face,
      iconScheme: icon.scheme,
      rank: requestedBy.rank,
      roleTitle,
    },
    ...(view.type === 'hire' && { hire: hireOf(view) }),
    ...(view.type === 'permission' && { permission: permissionOf(view) }),
    canAlways: view.type === 'permission' && canGrant,
    createdAt: view.createdAt.toISOString(),
    expiresAt: view.expiresAt.toISOString(),
    ...(view.decidedBy && { decidedBy: view.decidedBy }),
    ...(view.decidedAt && { decidedAt: view.decidedAt.toISOString() }),
    ...(view.undoUntil && { undoUntil: view.undoUntil.toISOString() }),
    ...(view.rejectReason !== null && { rejectReason: view.rejectReason }),
    ...(view.failureReason !== null && { failureReason: view.failureReason }),
    ...(view.resultAgentId !== null && { hiredAgentId: view.resultAgentId }),
    approvers: deciders
      .filter(
        (d) => d.role !== 'member' || d.projectIds.includes(view.projectId),
      )
      .map(({ userId, name, role }) => ({ userId, name, role })),
  }
}
