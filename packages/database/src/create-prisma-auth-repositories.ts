import type { AuthDeps } from '@capricorn/auth'

import type { PrismaClient } from './generated/client.ts'
import { PrismaAuditLog } from './repositories/prisma-audit-log.repository.ts'
import { PrismaCompanyRepository } from './repositories/prisma-company.repository.ts'
import { PrismaInviteRepository } from './repositories/prisma-invite.repository.ts'
import { PrismaLoginCodeRepository } from './repositories/prisma-login-code.repository.ts'
import { PrismaMembershipRepository } from './repositories/prisma-membership.repository.ts'
import { PrismaMfaChallengeRepository } from './repositories/prisma-mfa-challenge.repository.ts'
import { PrismaPairingCodeRepository } from './repositories/prisma-pairing-code.repository.ts'
import { PrismaRecoveryCodeRepository } from './repositories/prisma-recovery-code.repository.ts'
import { PrismaRefreshTokenRepository } from './repositories/prisma-refresh-token.repository.ts'
import { PrismaSessionRepository } from './repositories/prisma-session.repository.ts'
import { PrismaTwoFactorRepository } from './repositories/prisma-two-factor.repository.ts'
import { PrismaUserRepository } from './repositories/prisma-user.repository.ts'
import { PrismaVerificationTokenRepository } from './repositories/prisma-verification-token.repository.ts'

export type PrismaAuthRepositories = Pick<
  AuthDeps,
  | 'users'
  | 'sessions'
  | 'refreshTokens'
  | 'verificationTokens'
  | 'pairingCodes'
  | 'invites'
  | 'memberships'
  | 'companies'
  | 'audit'
  | 'loginCodes'
  | 'twoFactors'
  | 'recoveryCodes'
  | 'mfaChallenges'
>

/** Repositórios das portas de `@capricorn/auth` sobre o Postgres, todos no mesmo cliente. */
export function createPrismaAuthRepositories(
  prisma: PrismaClient,
): PrismaAuthRepositories {
  return {
    users: new PrismaUserRepository(prisma),
    sessions: new PrismaSessionRepository(prisma),
    refreshTokens: new PrismaRefreshTokenRepository(prisma),
    verificationTokens: new PrismaVerificationTokenRepository(prisma),
    pairingCodes: new PrismaPairingCodeRepository(prisma),
    invites: new PrismaInviteRepository(prisma),
    memberships: new PrismaMembershipRepository(prisma),
    companies: new PrismaCompanyRepository(prisma),
    audit: new PrismaAuditLog(prisma),
    loginCodes: new PrismaLoginCodeRepository(prisma),
    twoFactors: new PrismaTwoFactorRepository(prisma),
    recoveryCodes: new PrismaRecoveryCodeRepository(prisma),
    mfaChallenges: new PrismaMfaChallengeRepository(prisma),
  }
}
