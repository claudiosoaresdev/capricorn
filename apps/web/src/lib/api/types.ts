export type CompanyRole = 'owner' | 'admin' | 'member'

/** Uma empresa de `/me`: o vínculo de quem está logado. */
export type CompanyMembership = {
  companyId: string
  name: string
  role: CompanyRole
  projectIds: string[]
}

/** `GET /me` (apps/api). */
export type Me = {
  user: { id: string; name: string; email: string; emailVerified: boolean }
  companies: CompanyMembership[]
  /** Duas etapas: ligadas e quantos códigos de recuperação restam. */
  twoFactor: { enabled: boolean; recoveryCodesLeft: number }
}

/**
 * Access token do web (`/auth/login`, `/auth/refresh`, `/auth/2fa/verify`…):
 * o refresh token fica no cookie httpOnly da API e não vem no corpo.
 */
export type AccessTokenReply = {
  accessToken: string
  sessionId: string
  expiresIn: number
}

/** Login com duas etapas ligadas: o desafio para `POST /auth/2fa/verify`. */
export type MfaChallenge = {
  mfaRequired: true
  challengeToken: string
  expiresIn: number
}

/** `POST /auth/login` e `/auth/login/code/verify`. */
export type LoginReply = AccessTokenReply | MfaChallenge

/** Uma linha de `GET /auth/sessions`. */
export type DeviceSession = {
  id: string
  deviceName: string
  deviceKind: 'desktop' | 'mobile'
  lastUsedAt: string
  current: boolean
}

/** `POST /auth/pairing` (201). */
export type Pairing = { pairingId: string; code: string; expiresAt: string }

/** `GET /auth/pairing/:id`. */
export type PairingStatus = {
  status: 'pending' | 'paired' | 'expired'
  deviceName?: string
}

/** `POST /auth/2fa/setup`: o único lugar em que o segredo aparece. */
export type TwoFactorSetup = { otpauthUri: string; secret: string }

/** `POST /auth/2fa/enable` e `/auth/2fa/recovery-codes`. */
export type RecoveryCodes = { recoveryCodes: string[] }

/** `POST /invites/preview` com `{ token }` (público): o convite antes de aceitar. */
export type InvitePreview = {
  companyName: string
  inviterName: string
  role: 'admin' | 'member'
  email: string
}

/** `POST /companies` (201). */
export type CreatedCompany = { companyId: string; membershipId: string }

/** Uma linha de `GET /companies/:companyId/memberships`. */
export type Member = {
  membershipId: string
  name: string
  email: string
  role: CompanyRole
  projectIds: string[]
  isYou: boolean
}

/** Uma linha de `GET /companies/:companyId/invites` (só os pendentes). */
export type PendingInvite = {
  inviteId: string
  email: string
  role: 'admin' | 'member'
  projectIds: string[]
  expiresAt: string
}

/** Um chat é de uma pessoa com um agente num projeto. */
export type ChatKey = { companyId: string; projectId: string; agentId: string }

/** Uma linha de `GET …/agents/:agentId/messages` (da mais antiga à mais nova). */
export type ChatMessage = {
  id: string
  role: 'person' | 'agent'
  text: string
  status: 'queued' | 'delivered' | 'done' | 'failed'
  /** A execução que a mensagem abriu (pessoa) ou respondeu (agente). */
  runId?: string
  createdAt: string
}

/** O computador (runner) do projeto: ligado e quantos agentes estão parados. */
export type ChatRunner = { online: boolean; stoppedAgents: number }

/** `GET …/messages`; `runner: null` quando o projeto não tem computador. */
export type ChatHistory = {
  messages: ChatMessage[]
  runner: ChatRunner | null
}

/** `POST …/messages` (202). */
export type SentChatMessage = {
  messageId: string
  runId: string
  runner: 'online' | 'offline'
}

/** Setores das equipes (a Diretoria é só da Capri). */
export type Sector =
  'technology' | 'marketing' | 'finance' | 'hr' | 'product' | 'board'

/** Setores em que dá para contratar, na ordem das abas. */
export const HIRING_SECTORS = [
  'technology',
  'marketing',
  'finance',
  'hr',
  'product',
] as const satisfies readonly Sector[]

export type HiringSector = (typeof HIRING_SECTORS)[number]

export type AgentRank =
  'recruit' | 'operator' | 'specialist' | 'elite' | 'legend'

/** Uma função de `GET /companies/:id/roles` (catálogo primeiro, depois as da empresa). */
export type HireRole = {
  id: string
  sector: Sector
  title: string
  summary: string
  responsibilities: string[]
  tools: string[]
  starterSkills: string[]
  canLeadSquad: boolean
  hireable: true
  origin: 'catalog' | 'company'
}

/** `POST /companies/:id/roles`. */
export type NewRoleInput = {
  title: string
  sector: HiringSector
  summary: string
  responsibilities: string[]
  tools: string[]
  starterSkills: string[]
  canLeadSquad: boolean
}

export type Personality = {
  tone: 'direct' | 'warm' | 'formal' | 'humorous'
  pace: 'concise' | 'detailed'
  stance: 'cautious' | 'bold'
  reporting: 'bullets' | 'narrative'
  blurb: string
}

export type AgentIconScheme = 'a' | 'b'

/** `POST /companies/:id/hires/draw`: nada é gravado. */
export type HireDraw = {
  name: string
  iconFace: number
  iconScheme: AgentIconScheme
  personality: Personality
  reportSample: string
  modelId: string
}

/** Situação do agente agora: em execução, parado ou recém-contratado (sem execução). */
export type AgentStatus = 'working' | 'idle' | 'new'

/** Um agente na árvore da empresa (`GET /companies/:id/teams`). */
export type AgentCard = {
  id: string
  name: string
  rank: AgentRank
  iconFace: number
  iconScheme: AgentIconScheme
  roleTitle: string | null
  /** A função lidera squad (`false` sem função). */
  canLeadSquad: boolean
  /** ISO; desempate do líder automático (contratado primeiro). */
  hiredAt: string
  status: AgentStatus
}

export type TeamSquad = {
  id: string
  name: string
  /** O líder que vale agora (automático ou escolhido); `null` = ninguém pode liderar. */
  leader: { id: string; name: string; rank: AgentRank } | null
  leaderMode: 'auto' | 'manual'
  /** Quem escolheu o líder (modo `manual`). */
  leaderSetByName: string | null
  /** Quem criou o squad; `null` = a Capri. */
  createdByName: string | null
  /** ISO. */
  createdAt: string
  agents: AgentCard[]
}

export type Team = {
  id: string
  sector: Sector
  label: string
  squads: TeamSquad[]
}

/** `GET /companies/:id/teams`: a Capri (Diretoria, fora das equipes) e as equipes. */
export type TeamsResponse = {
  capri: AgentCard | null
  teams: Team[]
}

/** `POST /companies/:id/agents`: squad existente (`id`) ou novo (`newName`). */
export type HireInput = {
  roleId: string
  name: string
  iconFace: number
  iconScheme: AgentIconScheme
  personality: Personality
  squad?: { id: string } | { newName: string }
}

export type HiredAgent = { id: string; name: string; squadId: string }

/** Um modelo na ficha: os três aparecem; acima do rank vem `locked`. */
export type AgentModel = {
  id: string
  label: string
  cliAlias: 'haiku' | 'sonnet' | 'opus'
  minRank: AgentRank
  locked: boolean
}

/** Perfil da memória: o agente mesmo atualiza (três seções). */
export type AgentMemoryProfile = {
  company: string[]
  people: string[]
  work: string[]
}

/** `GET /companies/:id/agents/:agentId` (a ficha). */
export type AgentDetail = {
  id: string
  name: string
  iconFace: number
  iconScheme: AgentIconScheme
  rank: AgentRank
  rankLocked: boolean
  role: {
    id: string
    title: string
    sector: Sector
    summary: string
    responsibilities: string[]
    canLeadSquad: boolean
  } | null
  squad: { id: string; name: string } | null
  personality: Personality | null
  modelId: string
  workModelId: string
  models: AgentModel[]
  score: number | null
  tasksDone: number
  hiredAt: string
  /** `null` = Capri/sistema (ou a pessoa não existe mais). */
  hiredBy: { name: string } | null
  memory: { profile: AgentMemoryProfile; updatedAt: string | null }
  canEdit: boolean
}

/** `PATCH /companies/:id/agents/:agentId`: só o que muda. */
export type UpdateAgentInput = {
  name?: string
  personality?: Personality
  modelId?: string
  workModelId?: string
}

/** Uma conversa do agente (`GET …/history`), da mais nova à mais antiga. */
export type AgentHistoryItem = {
  chatId: string
  projectId: string
  projectName: string
  personName: string
  lastMessage: string
  at: string
}

/** Um evento da ficha (`GET …/events`), do mais novo ao mais antigo. */
export type AgentEventItem = {
  action: string
  actorName: string | null
  at: string
  metadata: Record<string, unknown> | null
}

/** Tipos de pedido do Sua vez (`@capricorn/agents`). */
export type ApprovalType =
  'permission' | 'hire' | 'skill_share' | 'publish' | 'spend'

/** Estados de um pedido do Sua vez (`@capricorn/agents`). */
export type ApprovalStatus =
  'pending' | 'approved' | 'rejected' | 'expired' | 'executed' | 'failed'

/** Quem pode decidir: Dono e Admins da empresa e os Membros do projeto. */
export type ApprovalApprover = {
  userId: string
  name: string
  role: CompanyRole
}

/** Ações do fluxo real que passam pela matriz de permissões (`@capricorn/agents`). */
export type PermissionAction =
  'READ' | 'EDIT' | 'RUN_COMMAND' | 'PUSH' | 'MERGE'

/** Rank e ação da matriz como a API devolve (`OPERATOR`, `RUN_COMMAND`). */
export type MatrixRank = Uppercase<AgentRank>
export type MatrixAction =
  'READ' | 'EDIT' | 'RUN_COMMAND' | 'PUSH' | 'MERGE' | 'PLAN' | 'HIRE'
/** `allow` o rank faz sozinho; `ask` pede na Sua vez; `deny` o projeto tirou. */
export type MatrixDecision = 'allow' | 'ask' | 'deny'
export type PermissionMatrix = Record<
  MatrixRank,
  Record<MatrixAction, MatrixDecision>
>

/** As colunas que o projeto muda (`PUT …/permissions/matrix`); Merge, Planos e Contratar seguem o rank. */
export type EditableMatrixAction = 'READ' | 'EDIT' | 'RUN_COMMAND' | 'PUSH'

/** `PUT …/permissions/matrix`: o nível já escolhido (o clique manda o próximo). */
export type SetPermissionCellInput = {
  rank: MatrixRank
  action: EditableMatrixAction
  level: MatrixDecision
}

/** `POST …/permissions/exceptions`. */
export type GrantExceptionInput = {
  agentId: string
  action: EditableMatrixAction
}

/** Uma exceção "Sempre para" do projeto; datas em ISO, `agentRank` é o de hoje. */
export type PermissionExceptionItem = {
  id: string
  agentId: string
  agentName: string
  agentRank: MatrixRank
  /** O rank quando foi dada: vale enquanto o agente for esse ou mais. */
  grantedAtRank: MatrixRank
  action: MatrixAction
  grantedByName: string
  createdAt: string
  revokedAt: string | null
  /** Só nas que caíram: revogada à mão ou o agente perdeu o rank. */
  reason: 'manual' | 'rank_dropped' | null
}

/** `GET /companies/:id/projects/:projectId/permissions`. */
export type ProjectPermissionsView = {
  matrix: PermissionMatrix
  /** As que valem hoje. */
  exceptions: PermissionExceptionItem[]
  /** Revogadas nos últimos 7 dias ou deixadas para trás pelo rank do agente. */
  fallen: PermissionExceptionItem[]
}

/** Um pedido do Sua vez (`GET /companies/:id/approvals`); datas em ISO. */
export type ApprovalItem = {
  id: string
  type: ApprovalType
  status: ApprovalStatus
  optional: boolean
  project: { id: string; name: string }
  requestedBy: {
    agentId: string
    name: string
    iconFace: number
    iconScheme: AgentIconScheme
    rank: AgentRank
    roleTitle: string
  }
  /** Só nos pedidos de contratação: o candidato, a função, o squad e o motivo. */
  hire?: {
    name: string
    iconFace: number
    iconScheme: AgentIconScheme
    roleTitle: string
    sector: Sector
    squadName: string
    personality: Personality
    reportSample: string
    reason: string
    modelId: string
  }
  /** Só nos pedidos de permissão: a ação da matriz e o que o `claude -p` quer rodar. */
  permission?: {
    action: PermissionAction
    /** Ferramenta do Claude Code (`Bash`, `Edit`, `Read`…). */
    toolName: string
    command: string | null
    path: string | null
    /** Aprovado com "Sempre para": virou exceção do agente no projeto. */
    always: boolean
  }
  /** A pessoa pode marcar "Sempre para" (Dono ou Admin, só em pedido de permissão). */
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
  approvers: ApprovalApprover[]
  /**
   * `expired_blocking`: o pedido expirou e a tarefa do plano depende dele
   * (passo Pausado · Sem aprovação); continua na fila até alguém retomar.
   */
  state?: 'expired_blocking'
  /** A tarefa de cima do plano que espera o pedido (`state: 'expired_blocking'`). */
  task?: { planId: string; taskId: string; n: number; title: string }
}

/** Pendentes e os decididos nas últimas 24 h, pendentes primeiro. */
export type ApprovalListView = {
  items: ApprovalItem[]
  pendingCount: number
}

/** Como está o gasto do mês diante do limite (`@capricorn/agents`): 80% avisa, 100% para. */
export type SpendingState = 'unlimited' | 'ok' | 'warning' | 'exhausted'

/** Limites do mês (`GET /companies/:id/spending`): valores em US$ com até 2 casas, datas em ISO. */
export type SpendingView = {
  /** `label` no formato `2026-11`; o mês vira no fuso da empresa. */
  month: { label: string; startsAt: string; renewsAt: string; daysLeft: number }
  company: {
    name: string
    limitUsd: number | null
    spentUsd: number
    state: SpendingState
    averagePerDayUsd: number
  }
  /** Por tipo de custo: modelos (Mastra), claude -p (estimado) e mídia. */
  byKind: { models: number; claudeCli: number; media: number }
  squads: {
    id: string
    name: string
    sector: Sector
    limitUsd: number | null
    spentUsd: number
    state: SpendingState
  }[]
  topAgents: {
    id: string
    name: string
    iconFace: number
    iconScheme: AgentIconScheme
    spentUsd: number
  }[]
}

/** Situação do projeto na barra lateral (uma frase por vez, nesta ordem de prioridade). */
export type ProjectSituation =
  | { kind: 'your_turn'; count: number }
  | { kind: 'working'; count: number }
  | { kind: 'up_to_date' }
  /** `since`: última vez que o runner apareceu (ISO), `null` se nunca. */
  | { kind: 'stopped'; since: string | null }
  | { kind: 'no_computer' }

/** Projeto da empresa (`GET /companies/:id/projects`); `path` é a pasta no computador ligado. */
export type ProjectItem = {
  id: string
  name: string
  path: string | null
  situation: ProjectSituation
}

/** O runner ligado da própria pessoa (`GET /companies/:id/runner`; só Dono e Admin). */
export type MyRunner = { id: string; name: string; online: true }

/** Pedido ao runner da pessoa (`POST …/runner/requests`): abrir o seletor ou ler uma pasta. */
export type RunnerRequestInput =
  { kind: 'pick' } | { kind: 'inspect'; path: string }

/**
 * `GET …/runner/requests/:id`. `result`: `{ path }` no `pick` (`null` = a pessoa
 * fechou o seletor), `FolderInspection` no `inspect`.
 */
export type RunnerRequestView = {
  id: string
  kind: 'pick' | 'inspect' | 'link'
  status: 'pending' | 'done' | 'failed' | 'expired'
  result: unknown
  error: { code: string; message: string } | null
}

/** `POST /companies/:id/projects` com pasta: `linkRequestId` acompanha o `project.link`. */
export type CreatedProject = {
  id: string
  name: string
  linkRequestId: string | null
}

/** Situação de um plano da Capri (`@capricorn/agents` `PLAN_STATUSES`). */
export type PlanStatus =
  | 'awaiting_start'
  | 'running'
  | 'paused'
  | 'no_credit'
  | 'failed'
  | 'completed'
  | 'cancelled'
  | 'replaced'

export type PlanTaskKind = 'work' | 'verify' | 'document' | 'subtask'

export type PlanTaskStatus =
  | 'pending'
  | 'waiting_leader'
  | 'waiting_reviewer'
  | 'distributing'
  | 'working'
  | 'reviewing'
  | 'paused_no_approval'
  | 'paused_no_credit'
  | 'failed'
  | 'done'
  | 'cancelled'

/** Um agente no plano (a Capri inclusa). */
export type PlanAgent = {
  id: string
  name: string
  rank: AgentRank
  iconFace: number
  iconScheme: AgentIconScheme
}

/**
 * A execução atual da tarefa: na fila (o agente está ocupado; `summary`
 * nulo) ou rodando (`summary`: a última ferramenta, nula antes da primeira).
 */
export type PlanTaskActivity = {
  agentId: string
  /** "Agente" se o agente saiu da empresa. */
  agentName: string
  state: 'queued' | 'working'
  summary: string | null
  at: string
}

/** Uma tarefa do plano (ou subtarefa, com `subtasks` vazia). */
export type PlanTask = {
  id: string
  n: number
  kind: PlanTaskKind
  title: string
  acceptance: string
  status: PlanTaskStatus
  /** `null`: sem squad, ou o squad não existe mais. */
  squad: { id: string; name: string } | null
  dependsOn: number[]
  leader: PlanAgent | null
  assignee: PlanAgent | null
  verifier: PlanAgent | null
  attempts: number
  reworks: number
  failureReason: string | null
  /** A execução atual espera vaga no runner ("Na fila"). */
  queued: boolean
  /** O que o agente faz agora; `null` sem execução atual (ou já terminada). */
  activity: PlanTaskActivity | null
  /** O pedido de permissão que expirou e segura o passo. */
  pausedApproval: { id: string; summary: string; expiredAt: string } | null
  threadId: string | null
  /** Só as da rodada atual. */
  subtasks: PlanTask[]
}

/** `GET /companies/:id/projects/:projectId/plans` (mais novo primeiro); datas em ISO. */
export type PlanView = {
  id: string
  chatId: string
  proposedByRunId: string
  title: string
  summary: string
  slug: string
  branch: string
  /** A worktree do plano no computador do runner (onde os agentes trabalham). */
  worktreePath: string
  status: PlanStatus
  estimateUsd: number
  estimateMinutes: number
  costUsd: number
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  fichaPath: string
  tasks: PlanTask[]
  /** Tarefas e subtarefas (da rodada atual) com execução rodando. */
  working: number
  /** Tarefas e subtarefas (da rodada atual) com execução na fila. */
  queued: number
}

/** Tipo do post do feed (`@capricorn/agents` `FEED_POST_TYPES`). */
export type FeedPostType =
  | 'message'
  | 'handoff'
  | 'help_request'
  | 'report'
  | 'decision'
  | 'approval'
  | 'system'

/** Uma thread do feed: a Geral (sempre a primeira) ou a de uma tarefa. */
export type FeedThread = {
  id: string
  kind: 'general' | 'task'
  /** `null` na Geral (ou se a tarefa sumiu). */
  task: {
    n: number
    title: string
    status: PlanTaskStatus
    planTitle: string
  } | null
  postCount: number
  /** `by`: nome do agente ou da pessoa, "Sistema", "Agente" ou "Pessoa". */
  lastPost: { by: string; text: string; at: string } | null
}

/** Quem escreveu o post; `agent: null` = o agente saiu da empresa. */
export type FeedAuthor =
  | { kind: 'agent'; agent: PlanAgent | null }
  | { kind: 'person'; userId: string | null; name: string }
  | { kind: 'system' }

/** `GET …/feed/threads/:threadId/posts` (mais antigo primeiro); datas em ISO. */
export type FeedPost = {
  id: string
  type: FeedPostType
  author: FeedAuthor
  text: string
  /** Squad do pedido de ajuda (`null` sem squad ou se ele sumiu). */
  targetSquad: { id: string; name: string } | null
  approvalId: string | null
  createdAt: string
}

/** Quem a lista do @ mostra (a Capri primeiro, com `squadName: null`). */
export type FeedMentionable = {
  agentId: string
  name: string
  squadName: string | null
  status: 'working' | 'waiting' | 'idle'
}

/**
 * Quem uma pessoa mencionou na thread e ainda não respondeu: `waiting` (a
 * menção não foi entregue), `queued` (a resposta está na fila) ou `working`
 * (respondendo; `summary` é a última ferramenta).
 */
export type FeedResponding = {
  agentId: string
  agentName: string
  state: 'waiting' | 'queued' | 'working'
  summary: string | null
}

/** `POST …/feed/threads/:threadId/posts`: o post e os agentes que viraram mensagem. */
export type FeedPostResult = {
  post: FeedPost
  mentioned: { agentId: string; name: string }[]
}
