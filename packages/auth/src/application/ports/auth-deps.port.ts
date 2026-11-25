import type { AccessTokenSigner } from './access-token-signer.port.ts'
import type { AuditLog } from './audit-log.port.ts'
import type { AuthEmailSender } from './auth-email-sender.port.ts'
import type { Clock } from './clock.port.ts'
import type { CompanyRepository } from './company-repository.port.ts'
import type { IdGenerator } from './id-generator.port.ts'
import type { InviteRepository } from './invite-repository.port.ts'
import type { MembershipRepository } from './membership-repository.port.ts'
import type { PairingCodeRepository } from './pairing-code-repository.port.ts'
import type { PasswordHasher } from './password-hasher.port.ts'
import type { RefreshTokenRepository } from './refresh-token-repository.port.ts'
import type { SecureTokenGenerator } from './secure-token-generator.port.ts'
import type { SessionRepository } from './session-repository.port.ts'
import type { TokenDigest } from './token-digest.port.ts'
import type { UserRepository } from './user-repository.port.ts'
import type { VerificationTokenRepository } from './verification-token-repository.port.ts'

export interface AuthDeps {
  users: UserRepository
  sessions: SessionRepository
  refreshTokens: RefreshTokenRepository
  verificationTokens: VerificationTokenRepository
  pairingCodes: PairingCodeRepository
  invites: InviteRepository
  memberships: MembershipRepository
  companies: CompanyRepository
  audit: AuditLog
  passwords: PasswordHasher
  accessTokens: AccessTokenSigner
  secureTokens: SecureTokenGenerator
  digest: TokenDigest
  email: AuthEmailSender
  clock: Clock
  ids: IdGenerator
}
