import { afterAll, describe, expect, it } from 'vitest'

import { createPrismaAuthRepositories } from './create-prisma-auth-repositories.ts'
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
import { createTestPrisma } from './testing/test-database.ts'

const prisma = createTestPrisma()

afterAll(() => prisma.$disconnect())

describe('createPrismaAuthRepositories', () => {
  it('monta todos os repositórios das portas de auth sobre o mesmo cliente', () => {
    const repositories = createPrismaAuthRepositories(prisma)

    expect(repositories.users).toBeInstanceOf(PrismaUserRepository)
    expect(repositories.sessions).toBeInstanceOf(PrismaSessionRepository)
    expect(repositories.refreshTokens).toBeInstanceOf(
      PrismaRefreshTokenRepository,
    )
    expect(repositories.verificationTokens).toBeInstanceOf(
      PrismaVerificationTokenRepository,
    )
    expect(repositories.pairingCodes).toBeInstanceOf(
      PrismaPairingCodeRepository,
    )
    expect(repositories.invites).toBeInstanceOf(PrismaInviteRepository)
    expect(repositories.memberships).toBeInstanceOf(PrismaMembershipRepository)
    expect(repositories.companies).toBeInstanceOf(PrismaCompanyRepository)
    expect(repositories.audit).toBeInstanceOf(PrismaAuditLog)
    expect(repositories.loginCodes).toBeInstanceOf(PrismaLoginCodeRepository)
    expect(repositories.twoFactors).toBeInstanceOf(PrismaTwoFactorRepository)
    expect(repositories.recoveryCodes).toBeInstanceOf(
      PrismaRecoveryCodeRepository,
    )
    expect(repositories.mfaChallenges).toBeInstanceOf(
      PrismaMfaChallengeRepository,
    )
  })
})
