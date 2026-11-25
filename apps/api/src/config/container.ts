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
  SetupTwoFactor,
  SignUp,
  StartPairing,
  type UserRepository,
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
  createPrismaAuthRepositories,
  createPrismaClient,
} from '@capricorn/database'
import type { ApiConfig as AppConfig } from '@capricorn/env/api'
import {
  createMailer,
  createTransport,
  type MailTransport,
} from '@capricorn/mailer'

import { LogNotifier } from '../adapters/outbound/chat/log-notifier.adapter.js'
import { ClaudeCodeExecutor } from '../adapters/outbound/claude-code/claude-code-executor.adapter.js'
import { BackgroundAuthEmailSender } from '../adapters/outbound/email/background-auth-email-sender.adapter.js'
import {
  MailerAuthEmailSender,
  type SentEmailEvent,
} from '../adapters/outbound/email/mailer-auth-email-sender.adapter.js'
import { EchoAgentBrain } from '../adapters/outbound/mastra/echo-agent-brain.adapter.js'
import { InMemoryTaskRepository } from '../adapters/outbound/persistence/in-memory/in-memory-task.repository.js'
import { SystemClock } from '../adapters/outbound/system/system-clock.adapter.js'
import { UuidIdGenerator } from '../adapters/outbound/system/uuid-id-generator.adapter.js'
import type { ApproveActionPort } from '../application/ports/inbound/approve-action.port.js'
import type { DelegateCodeTaskPort } from '../application/ports/inbound/delegate-code-task.port.js'
import type { HandleMessagePort } from '../application/ports/inbound/handle-message.port.js'
import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type { ChatNotifierPort } from '../application/ports/outbound/chat-notifier.port.js'
import type { CodeExecutorPort } from '../application/ports/outbound/code-executor.port.js'
import { ApproveAction } from '../application/use-cases/approve-action.use-case.js'
import { DelegateCodeTask } from '../application/use-cases/delegate-code-task.use-case.js'
import { HandleMessage } from '../application/use-cases/handle-message.use-case.js'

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

export interface Container {
  readonly handleMessage: HandleMessagePort
  readonly delegateCodeTask: DelegateCodeTaskPort
  readonly approveAction: ApproveActionPort
  readonly auth: AuthUseCases
  /** Lido pelo plugin `authorize` a cada requisição de `/companies/:companyId/*`. */
  readonly memberships: Pick<MembershipRepository, 'findByUserAndCompany'>
  /** Lido pelo plugin `agentAccess` a cada requisição de `/tasks*` e `/messages*`. */
  readonly users: Pick<UserRepository, 'findById'>
  /** Libera o que o container abriu (conexões do Prisma). Chamado no `onClose` do app. */
  close(): Promise<void>
}

/** Substituições pontuais (testes, ou trocar um adapter por outro). */
export interface ContainerOverrides {
  readonly executor?: CodeExecutorPort
  readonly notifier?: ChatNotifierPort
  readonly brain?: AgentBrainPort
  /** Todas as dependências de auth prontas (ex.: em memória nos testes); dispensa Prisma e mailer. */
  readonly authDeps?: AuthDeps
  /** Transporte de e-mail no lugar do escolhido por `MAIL_TRANSPORT`. */
  readonly mailTransport?: MailTransport
}

/** No Ethereal, mostra no log o link para ver o e-mail (sem o destinatário). */
export function logEmailPreview(
  write: (line: string) => void,
): (event: SentEmailEvent) => void {
  return ({ template, previewUrl }) => {
    if (previewUrl) write(`[mail] ${template}: ${previewUrl}\n`)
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

interface OwnedAuthDeps {
  readonly deps: AuthDeps
  readonly close: () => Promise<void>
}

async function createAuthDeps(
  config: AppConfig,
  overrides: ContainerOverrides,
): Promise<OwnedAuthDeps> {
  const transport =
    overrides.mailTransport ?? (await createTransport(config.mail))
  const prisma = createPrismaClient(config.databaseUrl)
  const deps: AuthDeps = {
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
  return { deps, close: () => prisma.$disconnect() }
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
  const executor =
    overrides.executor ??
    new ClaudeCodeExecutor({
      binary: config.claudeBin,
      cwd: config.claudeWorkdir,
    })
  const notifier =
    overrides.notifier ??
    new LogNotifier((line) => process.stdout.write(`${line}\n`))
  const brain = overrides.brain ?? new EchoAgentBrain()
  const tasks = new InMemoryTaskRepository()
  // authDeps dados (testes) pertencem a quem os passou: o container não fecha nada.
  const { deps: authDeps, close } = overrides.authDeps
    ? { deps: overrides.authDeps, close: async () => {} }
    : await createAuthDeps(config, overrides)

  const runDeps = { executor, tasks, notifier }

  return {
    handleMessage: new HandleMessage({ brain, notifier }),
    delegateCodeTask: new DelegateCodeTask({
      ...runDeps,
      clock: new SystemClock(),
      ids: new UuidIdGenerator(),
    }),
    approveAction: new ApproveAction(runDeps),
    auth: createAuthUseCases(authDeps),
    memberships: authDeps.memberships,
    users: authDeps.users,
    close,
  }
}
