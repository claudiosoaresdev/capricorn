import { type AuthDeps, AuthenticateAccessToken } from '@capricorn/auth'
import { JwtAccessTokenSigner } from '@capricorn/auth/node'
import {
  createPrismaAuthRepositories,
  createPrismaClient,
} from '@capricorn/database'

import { buildApp } from './adapters/inbound/http/build-app.js'
import { createContainer } from './config/container.js'
import { loadConfig } from './config/env.js'

const config = loadConfig(process.env)
const repositories = createPrismaAuthRepositories(
  createPrismaClient(config.databaseUrl),
)

// Composição parcial e provisória: `AuthenticateAccessToken` só lê sessões, assinador e relógio.
// O `AuthDeps` completo (e-mail, cripto, casos de uso) entra no container junto com as rotas de
// auth; até lá o cast abaixo é seguro porque nenhuma outra porta é chamada.
const requestAuthDeps = {
  ...repositories,
  accessTokens: new JwtAccessTokenSigner(config.jwtAccessSecret),
  clock: { now: () => new Date() },
} satisfies Pick<
  AuthDeps,
  'sessions' | 'memberships' | 'accessTokens' | 'clock'
>

const app = await buildApp({
  config,
  container: createContainer(config),
  auth: {
    authenticateAccessToken: new AuthenticateAccessToken(
      requestAuthDeps as unknown as AuthDeps,
    ),
    memberships: requestAuthDeps.memberships,
  },
})

try {
  await app.listen({ host: config.host, port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
