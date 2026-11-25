import type { AuthDeps } from '../application/ports/auth-deps.port.ts'
import { FakeAccessTokenSigner } from './fake-access-token-signer.ts'
import { FakeClock } from './fake-clock.ts'
import { FakePasswordHasher } from './fake-password-hasher.ts'
import { FakeSecureTokenGenerator } from './fake-secure-token-generator.ts'
import { FakeTokenDigest } from './fake-token-digest.ts'
import {
  InMemoryCompanyRepository,
  InMemoryInviteRepository,
  InMemoryMembershipRepository,
  InMemoryPairingCodeRepository,
  InMemoryRefreshTokenRepository,
  InMemorySessionRepository,
  InMemoryUserRepository,
  InMemoryVerificationTokenRepository,
} from './in-memory-repositories.ts'
import { RecordingAuditLog } from './recording-audit-log.ts'
import { RecordingEmailSender } from './recording-email-sender.ts'
import { SequentialIds } from './sequential-ids.ts'

export interface InMemoryAuthDeps extends AuthDeps {
  users: InMemoryUserRepository
  sessions: InMemorySessionRepository
  refreshTokens: InMemoryRefreshTokenRepository
  verificationTokens: InMemoryVerificationTokenRepository
  pairingCodes: InMemoryPairingCodeRepository
  invites: InMemoryInviteRepository
  memberships: InMemoryMembershipRepository
  companies: InMemoryCompanyRepository
  audit: RecordingAuditLog
  passwords: FakePasswordHasher
  accessTokens: FakeAccessTokenSigner
  secureTokens: FakeSecureTokenGenerator
  digest: FakeTokenDigest
  email: RecordingEmailSender
  clock: FakeClock
  ids: SequentialIds
}

/**
 * Monta um `AuthDeps` com repositórios em memória e fakes determinísticos.
 * Chaves em `overrides` substituem o padrão (e o tipo da chave passa a ser o do override).
 */
export function createInMemoryAuthDeps<
  O extends Partial<AuthDeps> = Record<never, never>,
>(overrides?: O): Omit<InMemoryAuthDeps, keyof O> & O {
  const users = overrides?.users ?? new InMemoryUserRepository()
  const memberships =
    overrides?.memberships ?? new InMemoryMembershipRepository(users)
  const defaults: InMemoryAuthDeps = {
    users: users as InMemoryUserRepository,
    sessions: new InMemorySessionRepository(),
    refreshTokens: new InMemoryRefreshTokenRepository(),
    verificationTokens: new InMemoryVerificationTokenRepository(),
    pairingCodes: new InMemoryPairingCodeRepository(),
    invites: new InMemoryInviteRepository(),
    memberships: memberships as InMemoryMembershipRepository,
    companies: new InMemoryCompanyRepository(memberships),
    audit: new RecordingAuditLog(),
    passwords: new FakePasswordHasher(),
    accessTokens: new FakeAccessTokenSigner(),
    secureTokens: new FakeSecureTokenGenerator(),
    digest: new FakeTokenDigest(),
    email: new RecordingEmailSender(),
    clock: new FakeClock(),
    ids: new SequentialIds(),
  }
  return { ...defaults, ...overrides } as Omit<InMemoryAuthDeps, keyof O> & O
}
