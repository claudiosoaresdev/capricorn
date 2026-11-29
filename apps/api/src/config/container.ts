import {
  AcceptInvite,
  type AuthDeps,
  AuthenticateAccessToken,
  ChangeMemberRole,
  ChangePassword,
  CreateCompany,
  CreateInvite,
  DisableTwoFactor,
  EnableTwoFactor,
  ForgotPassword,
  GetMe,
  GetPairingStatus,
  ListInvites,
  ListMembers,
  ListSessions,
  Login,
  Logout,
  type MembershipRepository,
  PreviewInvite,
  RedeemPairing,
  RefreshSession,
  RegenerateRecoveryCodes,
  RemoveMember,
  RenameSession,
  RequestLoginCode,
  ResendEmailVerification,
  ResetPassword,
  RevokeInvite,
  RevokeOtherSessions,
  RevokeSession,
  type SessionRepository,
  SetupTwoFactor,
  SignUp,
  StartPairing,
  VerifyEmail,
  VerifyLoginCode,
  VerifyTwoFactor,
} from '@capricorn/auth'
import {
  AesGcmSecretCipher,
  BcryptPasswordHasher,
  HmacCodeDigest,
  JwtAccessTokenSigner,
  NodeOneTimeCodeGenerator,
  NodeRecoveryCodeGenerator,
  NodeSecureTokenGenerator,
  OtpauthTotpVerifier,
  Sha256TokenDigest,
} from '@capricorn/auth/node'
import {
  createPrismaAgentRepositories,
  createPrismaAuthRepositories,
  createPrismaClient,
  createPrismaRunnerRequestRepositories,
  type PrismaClient,
} from '@capricorn/database'
import type { ApiConfig as AppConfig } from '@capricorn/env/api'
import {
  createMailer,
  createTransport,
  type MailTransport,
} from '@capricorn/mailer'

import { BackgroundAuthEmailSender } from '../adapters/outbound/email/background-auth-email-sender.adapter.js'
import {
  MailerAuthEmailSender,
  type SentEmailEvent,
} from '../adapters/outbound/email/mailer-auth-email-sender.adapter.js'
import { SystemClock } from '../adapters/outbound/system/system-clock.adapter.js'
import { UuidIdGenerator } from '../adapters/outbound/system/uuid-id-generator.adapter.js'
import type { AgentRepositories } from '../application/ports/outbound/agent-repositories.port.js'
import type { ErrorLogPort } from '../application/ports/outbound/error-log.port.js'
import type { RandomPort } from '../application/ports/outbound/random.port.js'
import { RunHub } from '../application/services/run-hub.js'
import { AdvancePlans } from '../application/use-cases/advance-plans.use-case.js'
import { CancelPlan } from '../application/use-cases/cancel-plan.use-case.js'
import { CancelRun } from '../application/use-cases/cancel-run.use-case.js'
import { CreateProject } from '../application/use-cases/create-project.use-case.js'
import { CreateRole } from '../application/use-cases/create-role.use-case.js'
import { CreateRunnerRequest } from '../application/use-cases/create-runner-request.use-case.js'
import { CreateSquad } from '../application/use-cases/create-squad.use-case.js'
import { CreateTeam } from '../application/use-cases/create-team.use-case.js'
import { DecideApproval } from '../application/use-cases/decide-approval.use-case.js'
import { DispatchMentions } from '../application/use-cases/dispatch-mentions.use-case.js'
import { DrawHire } from '../application/use-cases/draw-hire.use-case.js'
import { GetAgent } from '../application/use-cases/get-agent.use-case.js'
import { GetMyRunner } from '../application/use-cases/get-my-runner.use-case.js'
import { GetProjectPermissions } from '../application/use-cases/get-project-permissions.use-case.js'
import { GetRunnerRequest } from '../application/use-cases/get-runner-request.use-case.js'
import { GetSpending } from '../application/use-cases/get-spending.use-case.js'
import { GrantPermissionException } from '../application/use-cases/grant-permission-exception.use-case.js'
import { HireAgent } from '../application/use-cases/hire-agent.use-case.js'
import { ListAgentEvents } from '../application/use-cases/list-agent-events.use-case.js'
import { ListAgentHistory } from '../application/use-cases/list-agent-history.use-case.js'
import { ListApprovals } from '../application/use-cases/list-approvals.use-case.js'
import { ListChatMessages } from '../application/use-cases/list-chat-messages.use-case.js'
import { ListFeedPosts } from '../application/use-cases/list-feed-posts.use-case.js'
import { ListFeedThreads } from '../application/use-cases/list-feed-threads.use-case.js'
import { ListMentionables } from '../application/use-cases/list-mentionables.use-case.js'
import { ListPlans } from '../application/use-cases/list-plans.use-case.js'
import { ListProjects } from '../application/use-cases/list-projects.use-case.js'
import { ListRoles } from '../application/use-cases/list-roles.use-case.js'
import { ListTeams } from '../application/use-cases/list-teams.use-case.js'
import { PostToFeed } from '../application/use-cases/post-to-feed.use-case.js'
import { ProcessDueApprovals } from '../application/use-cases/process-due-approvals.use-case.js'
import { RecordRunnerEvent } from '../application/use-cases/record-runner-event.use-case.js'
import { RegisterRunner } from '../application/use-cases/register-runner.use-case.js'
import { ResumeTask } from '../application/use-cases/resume-task.use-case.js'
import { RetryTask } from '../application/use-cases/retry-task.use-case.js'
import { RevokePermissionException } from '../application/use-cases/revoke-permission-exception.use-case.js'
import { SendChatMessage } from '../application/use-cases/send-chat-message.use-case.js'
import { SetPermissionCell } from '../application/use-cases/set-permission-cell.use-case.js'
import { SetSpendingLimit } from '../application/use-cases/set-spending-limit.use-case.js'
import { SetSquadLeader } from '../application/use-cases/set-squad-leader.use-case.js'
import { StartPlan } from '../application/use-cases/start-plan.use-case.js'
import { StreamRunEvents } from '../application/use-cases/stream-run-events.use-case.js'
import { UndoApproval } from '../application/use-cases/undo-approval.use-case.js'
import { UpdateAgent } from '../application/use-cases/update-agent.use-case.js'

/** Casos de uso de `@capricorn/auth` que as rotas HTTP chamam. */
export interface AuthUseCases {
  readonly authenticateAccessToken: AuthenticateAccessToken
  readonly signUp: SignUp
  readonly verifyEmail: VerifyEmail
  readonly resendEmailVerification: ResendEmailVerification
  readonly login: Login
  readonly requestLoginCode: RequestLoginCode
  readonly verifyLoginCode: VerifyLoginCode
  readonly refreshSession: RefreshSession
  readonly logout: Logout
  readonly listSessions: ListSessions
  readonly revokeSession: RevokeSession
  readonly renameSession: RenameSession
  readonly revokeOtherSessions: RevokeOtherSessions
  readonly forgotPassword: ForgotPassword
  readonly resetPassword: ResetPassword
  readonly changePassword: ChangePassword
  readonly startPairing: StartPairing
  readonly getPairingStatus: GetPairingStatus
  readonly redeemPairing: RedeemPairing
  readonly getMe: GetMe
  readonly setupTwoFactor: SetupTwoFactor
  readonly enableTwoFactor: EnableTwoFactor
  readonly verifyTwoFactor: VerifyTwoFactor
  readonly regenerateRecoveryCodes: RegenerateRecoveryCodes
  readonly disableTwoFactor: DisableTwoFactor
  readonly createCompany: CreateCompany
  readonly createInvite: CreateInvite
  readonly listInvites: ListInvites
  readonly revokeInvite: RevokeInvite
  readonly listMembers: ListMembers
  readonly changeMemberRole: ChangeMemberRole
  readonly removeMember: RemoveMember
  readonly acceptInvite: AcceptInvite
  readonly previewInvite: PreviewInvite
}

/** Projetos, contratação, ficha do agente, gateway dos runners, chat com os agentes e o hub das execuções ao vivo. */
export interface AgentUseCases {
  readonly runHub: RunHub
  readonly createProject: CreateProject
  /** Projetos da barra lateral com a situação de cada um. */
  readonly listProjects: ListProjects
  readonly listRoles: ListRoles
  readonly createRole: CreateRole
  readonly drawHire: DrawHire
  readonly listTeams: ListTeams
  readonly createTeam: CreateTeam
  readonly createSquad: CreateSquad
  readonly setSquadLeader: SetSquadLeader
  readonly hireAgent: HireAgent
  readonly getAgent: GetAgent
  readonly updateAgent: UpdateAgent
  readonly listAgentHistory: ListAgentHistory
  readonly listAgentEvents: ListAgentEvents
  readonly registerRunner: RegisterRunner
  readonly recordRunnerEvent: RecordRunnerEvent
  /** Janela "Abrir projeto": o runner ligado da pessoa e os pedidos a ele (escolher e ler pasta). */
  readonly getMyRunner: GetMyRunner
  readonly createRunnerRequest: CreateRunnerRequest
  readonly getRunnerRequest: GetRunnerRequest
  readonly sendChatMessage: SendChatMessage
  readonly listChatMessages: ListChatMessages
  readonly cancelRun: CancelRun
  readonly streamRunEvents: StreamRunEvents
  readonly listApprovals: ListApprovals
  readonly decideApproval: DecideApproval
  readonly undoApproval: UndoApproval
  readonly getProjectPermissions: GetProjectPermissions
  readonly revokePermissionException: RevokePermissionException
  readonly setPermissionCell: SetPermissionCell
  readonly grantPermissionException: GrantPermissionException
  readonly getSpending: GetSpending
  readonly setSpendingLimit: SetSpendingLimit
  /** Rodada do varredor do Sua vez; quem liga o varredor é o `main.ts`. */
  readonly processDueApprovals: ProcessDueApprovals
  /** Rodada do varredor dos planos (e o passo na hora ao iniciar um); ligado no `main.ts`. */
  readonly advancePlans: AdvancePlans
  /** Painel "Plano": listar, iniciar, cancelar, retomar e tentar de novo. */
  readonly listPlans: ListPlans
  readonly startPlan: StartPlan
  readonly cancelPlan: CancelPlan
  readonly resumeTask: ResumeTask
  readonly retryTask: RetryTask
  /** Rodada das menções do feed (no varredor dos planos, depois dele): respostas e posts delas. */
  readonly dispatchMentions: DispatchMentions
  /** Feed do projeto: threads, posts, escrever (com menções) e a lista do @. */
  readonly listFeedThreads: ListFeedThreads
  readonly listFeedPosts: ListFeedPosts
  readonly postToFeed: PostToFeed
  readonly listMentionables: ListMentionables
}

export interface Container {
  readonly auth: AuthUseCases
  readonly agents: AgentUseCases
  /** Lido pelo plugin `authorize` a cada requisição de `/companies/:companyId/*`. */
  readonly memberships: Pick<MembershipRepository, 'findByUserAndCompany'>
  /** Lido pelo gateway dos runners: a sessão precisa ser DESKTOP. */
  readonly sessions: Pick<SessionRepository, 'findById'>
  /** Libera o que o container abriu (conexões do Prisma). Chamado no `onClose` do app. */
  close(): Promise<void>
}

/** Substituições pontuais (testes, ou trocar um adapter por outro). */
export interface ContainerOverrides {
  /** Repositórios dos agentes prontos (ex.: em memória nos testes); dispensa o Prisma deles. */
  readonly agents?: AgentRepositories
  /** Todas as dependências de auth prontas (ex.: em memória nos testes); dispensa Prisma e mailer. */
  readonly authDeps?: AuthDeps
  /** Transporte de e-mail no lugar do escolhido por `MAIL_TRANSPORT`. */
  readonly mailTransport?: MailTransport
  /** Gerador dos sorteios da contratação (padrão `Math.random`); os testes fixam um. */
  readonly random?: RandomPort
}

/** No Ethereal, mostra no log o link para ver o e-mail (sem o destinatário). */
export function logEmailPreview(
  write: (line: string) => void,
): (event: SentEmailEvent) => void {
  return ({ template, previewUrl }) => {
    if (previewUrl) write(`[mail] ${template}: ${previewUrl}\n`)
  }
}

/** Erro que não volta para quem pediu (ex.: o passo do plano depois de iniciar): uma linha. */
export function errorLog(write: (line: string) => void): ErrorLogPort {
  return {
    error(message, error) {
      const detail = error instanceof Error ? error.message : String(error)
      write(`[api] ${message}: ${detail}\n`)
    },
  }
}

/** E-mail em segundo plano que falhou: método e mensagem, sem o destinatário. */
export function logEmailFailure(
  write: (line: string) => void,
): (method: string, error: unknown) => void {
  return (method, error) => {
    const message = error instanceof Error ? error.message : String(error)
    write(`[mail] falha em ${method}: ${message}\n`)
  }
}

async function createAuthDeps(
  config: AppConfig,
  overrides: ContainerOverrides,
  prisma: PrismaClient,
): Promise<AuthDeps> {
  const transport =
    overrides.mailTransport ?? (await createTransport(config.mail))
  return {
    ...createPrismaAuthRepositories(prisma),
    passwords: new BcryptPasswordHasher(),
    accessTokens: new JwtAccessTokenSigner(config.jwtAccessSecret),
    secureTokens: new NodeSecureTokenGenerator(),
    digest: new Sha256TokenDigest(),
    oneTimeCodes: new NodeOneTimeCodeGenerator(),
    codeDigest: new HmacCodeDigest(config.codePepper),
    totp: new OtpauthTotpVerifier(),
    secretCipher: new AesGcmSecretCipher(config.totpEncryptionKey),
    recoveryCodeGenerator: new NodeRecoveryCodeGenerator(),
    email: new BackgroundAuthEmailSender(
      new MailerAuthEmailSender(
        createMailer({ transport, from: config.emailFrom }),
        config.appUrl,
        { onSent: logEmailPreview(process.stdout.write.bind(process.stdout)) },
      ),
      { onError: logEmailFailure(process.stderr.write.bind(process.stderr)) },
    ),
    clock: new SystemClock(),
    ids: new UuidIdGenerator(),
  }
}

function createAgentUseCases(
  agents: AgentRepositories,
  authDeps: AuthDeps,
  random: RandomPort,
): AgentUseCases {
  const runHub = new RunHub()
  const clock = new SystemClock()
  const ids = new UuidIdGenerator()
  const planDeps = {
    ...agents,
    // o fuso da empresa fecha o mês do limite de gasto
    companies: authDeps.companies,
    users: authDeps.users,
    hub: runHub,
    audit: authDeps.audit,
    clock,
    ids,
  }
  const advancePlans = new AdvancePlans(planDeps)
  const planActions = {
    ...planDeps,
    advancePlans,
    log: errorLog(process.stderr.write.bind(process.stderr)),
  }
  return {
    runHub,
    createProject: new CreateProject({
      ...agents,
      hub: runHub,
      audit: authDeps.audit,
      clock,
      ids,
    }),
    listProjects: new ListProjects({ ...agents, hub: runHub }),
    listRoles: new ListRoles(agents),
    createRole: new CreateRole({ agentRoles: agents.agentRoles, clock, ids }),
    drawHire: new DrawHire({ ...agents, random }),
    listTeams: new ListTeams(agents),
    createTeam: new CreateTeam({ ...agents, audit: authDeps.audit }),
    createSquad: new CreateSquad({ ...agents, audit: authDeps.audit }),
    setSquadLeader: new SetSquadLeader({ ...agents, audit: authDeps.audit }),
    hireAgent: new HireAgent({
      ...agents,
      audit: authDeps.audit,
      clock,
      ids,
    }),
    getAgent: new GetAgent({ ...agents, users: authDeps.users }),
    updateAgent: new UpdateAgent({
      ...agents,
      users: authDeps.users,
      audit: authDeps.audit,
    }),
    listAgentHistory: new ListAgentHistory(agents),
    listAgentEvents: new ListAgentEvents({ ...agents, users: authDeps.users }),
    registerRunner: new RegisterRunner({
      ...agents,
      memberships: authDeps.memberships,
      audit: authDeps.audit,
      clock,
      ids,
    }),
    recordRunnerEvent: new RecordRunnerEvent({
      ...agents,
      hub: runHub,
      random,
      audit: authDeps.audit,
      clock,
      ids,
    }),
    getMyRunner: new GetMyRunner({ ...agents, hub: runHub }),
    createRunnerRequest: new CreateRunnerRequest({
      ...agents,
      hub: runHub,
      clock,
      ids,
    }),
    getRunnerRequest: new GetRunnerRequest({ ...agents, clock }),
    sendChatMessage: new SendChatMessage({
      ...agents,
      // o fuso da empresa fecha o mês do limite de gasto
      companies: authDeps.companies,
      hub: runHub,
      clock,
      ids,
    }),
    listChatMessages: new ListChatMessages({ ...agents, hub: runHub }),
    cancelRun: new CancelRun({ ...agents, hub: runHub, clock, ids }),
    streamRunEvents: new StreamRunEvents({ ...agents, hub: runHub }),
    listApprovals: new ListApprovals({
      ...agents,
      memberships: authDeps.memberships,
      users: authDeps.users,
      clock,
    }),
    decideApproval: new DecideApproval({
      ...agents,
      memberships: authDeps.memberships,
      users: authDeps.users,
      audit: authDeps.audit,
      clock,
    }),
    undoApproval: new UndoApproval({
      ...agents,
      memberships: authDeps.memberships,
      users: authDeps.users,
      audit: authDeps.audit,
      clock,
    }),
    getProjectPermissions: new GetProjectPermissions({ ...agents, clock }),
    revokePermissionException: new RevokePermissionException({
      ...agents,
      audit: authDeps.audit,
      clock,
    }),
    setPermissionCell: new SetPermissionCell({
      ...agents,
      audit: authDeps.audit,
      clock,
    }),
    grantPermissionException: new GrantPermissionException({
      ...agents,
      audit: authDeps.audit,
      clock,
    }),
    getSpending: new GetSpending({
      ...agents,
      companies: authDeps.companies,
      clock,
    }),
    setSpendingLimit: new SetSpendingLimit({
      ...agents,
      companies: authDeps.companies,
      audit: authDeps.audit,
      clock,
    }),
    processDueApprovals: new ProcessDueApprovals({
      ...agents,
      hub: runHub,
      audit: authDeps.audit,
      clock,
      ids,
      random,
    }),
    advancePlans,
    listPlans: new ListPlans(agents),
    startPlan: new StartPlan(planActions),
    cancelPlan: new CancelPlan(planActions),
    resumeTask: new ResumeTask(planActions),
    retryTask: new RetryTask(planActions),
    dispatchMentions: new DispatchMentions(planDeps),
    listFeedThreads: new ListFeedThreads(planDeps),
    listFeedPosts: new ListFeedPosts(planDeps),
    postToFeed: new PostToFeed(planDeps),
    listMentionables: new ListMentionables(agents),
  }
}

function createAuthUseCases(deps: AuthDeps): AuthUseCases {
  return {
    authenticateAccessToken: new AuthenticateAccessToken(deps),
    signUp: new SignUp(deps),
    verifyEmail: new VerifyEmail(deps),
    resendEmailVerification: new ResendEmailVerification(deps),
    login: new Login(deps),
    requestLoginCode: new RequestLoginCode(deps),
    verifyLoginCode: new VerifyLoginCode(deps),
    refreshSession: new RefreshSession(deps),
    logout: new Logout(deps),
    listSessions: new ListSessions(deps),
    revokeSession: new RevokeSession(deps),
    renameSession: new RenameSession(deps),
    revokeOtherSessions: new RevokeOtherSessions(deps),
    forgotPassword: new ForgotPassword(deps),
    resetPassword: new ResetPassword(deps),
    changePassword: new ChangePassword(deps),
    startPairing: new StartPairing(deps),
    getPairingStatus: new GetPairingStatus(deps),
    redeemPairing: new RedeemPairing(deps),
    getMe: new GetMe(deps),
    setupTwoFactor: new SetupTwoFactor(deps),
    enableTwoFactor: new EnableTwoFactor(deps),
    verifyTwoFactor: new VerifyTwoFactor(deps),
    regenerateRecoveryCodes: new RegenerateRecoveryCodes(deps),
    disableTwoFactor: new DisableTwoFactor(deps),
    createCompany: new CreateCompany(deps),
    createInvite: new CreateInvite(deps),
    listInvites: new ListInvites(deps),
    revokeInvite: new RevokeInvite(deps),
    listMembers: new ListMembers(deps),
    changeMemberRole: new ChangeMemberRole(deps),
    removeMember: new RemoveMember(deps),
    acceptInvite: new AcceptInvite(deps),
    previewInvite: new PreviewInvite(deps),
  }
}

/**
 * Composition root: o único lugar que liga porta → adapter. Assíncrono porque o transporte
 * do Ethereal cria a conta de teste na subida.
 */
export async function createContainer(
  config: AppConfig,
  overrides: ContainerOverrides = {},
): Promise<Container> {
  // Um Prisma só, criado se alguma parte não veio pronta; dependências dadas (testes)
  // pertencem a quem as passou: o container não fecha nada delas.
  let prisma: PrismaClient | undefined
  const db = () => (prisma ??= createPrismaClient(config.databaseUrl))
  const authDeps =
    overrides.authDeps ?? (await createAuthDeps(config, overrides, db()))
  const agents = overrides.agents ?? {
    ...createPrismaAgentRepositories(db()),
    ...createPrismaRunnerRequestRepositories(db()),
  }

  return {
    auth: createAuthUseCases(authDeps),
    agents: createAgentUseCases(
      agents,
      authDeps,
      overrides.random ?? Math.random,
    ),
    memberships: authDeps.memberships,
    sessions: authDeps.sessions,
    close: async () => {
      await prisma?.$disconnect()
    },
  }
}
