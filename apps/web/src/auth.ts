import { cookies } from 'next/headers'
import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'

import {
  authorizeCredentials,
  type ChallengeStore,
  type CredentialsUser,
} from './lib/auth/credentials'
import { rotateIfNeeded } from './lib/auth/jwt'
import { AUTH_BASE_PATH, CHALLENGE_COOKIE } from './lib/auth/session-config'

/** O refresh token vence com 30 dias parado (spec): o cookie da sessão também. */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

/** Desafio das duas etapas: cookie httpOnly que só as rotas do next-auth leem. */
async function challengeStore(): Promise<ChallengeStore> {
  const jar = await cookies()
  const options = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: AUTH_BASE_PATH,
  }
  return {
    get: () => jar.get(CHALLENGE_COOKIE)?.value || undefined,
    set: (value, maxAge) =>
      jar.set(CHALLENGE_COOKIE, value, { ...options, maxAge }),
    clear: () => jar.set(CHALLENGE_COOKIE, '', { ...options, maxAge: 0 }),
  }
}

function wantsRefresh(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as Record<string, unknown>).refresh === true
  )
}

/**
 * Sessão do web com next-auth (JWT num cookie criptografado e httpOnly):
 * - provider Credentials que chama a API (senha, código por e-mail, duas
 *   etapas e convite com conta nova), ver `authorizeCredentials`;
 * - callback `jwt` renova o access token (15 min) trocando o refresh token,
 *   que é opaco e rotativo na API;
 * - a sessão que chega ao navegador só tem o access token e o vencimento
 *   (o axios chama a API direto com ele); o refresh nunca sai do servidor.
 * Rotas do next-auth em `/auth/*` (`src/app/auth/[...nextauth]`).
 */
export const { handlers, auth, signOut } = NextAuth({
  basePath: AUTH_BASE_PATH,
  trustHost: true,
  session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE_SECONDS },
  pages: { signIn: '/sign-in', error: '/sign-in' },
  providers: [
    Credentials({
      id: 'credentials',
      credentials: {
        kind: {},
        email: {},
        password: {},
        code: {},
        recoveryCode: {},
        token: {},
        name: {},
        deviceName: {},
      },
      authorize: async (input, request) =>
        authorizeCredentials(input, request.headers, await challengeStore()),
    }),
  ],
  callbacks: {
    jwt: async ({ token, user, trigger, session }) => {
      if (user) {
        const signedIn = user as CredentialsUser
        return {
          sub: signedIn.sessionId,
          accessToken: signedIn.accessToken,
          refreshToken: signedIn.refreshToken,
          sessionId: signedIn.sessionId,
          expiresAt: signedIn.expiresAt,
        }
      }
      return rotateIfNeeded(token, {
        force: trigger === 'update' && wantsRefresh(session),
      })
    },
    session: ({ session, token }) => ({
      ...session,
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
      error: token.error,
    }),
  },
  logger: {
    // login recusado é resposta esperada, não erro do servidor
    error: (error) => {
      if (error.name === 'CredentialsSignin') return
      console.error(error)
    },
  },
})
