import type { FastifyReply, FastifyRequest } from 'fastify'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  AuthError,
  type MfaChallengeResult,
  type TokenPair,
} from '@capricorn/auth'

import type { AuthUseCases } from '../../../../config/container.js'
import { RATE_RULES, rateLimited } from '../rate-limit.js'
import {
  clearRefreshCookie,
  deliverTokens,
  refreshTokenOf,
  type SessionCookieOptions,
} from '../session-cookie.js'
import {
  bearerSecurity,
  deviceNameField,
  emailField,
  idParam,
  loginResponse,
  nameField,
  noContent,
  passwordField,
  recoveryCodeField,
  sixDigitCodeField,
  tokenField,
  tokenPairResponse,
} from './schemas.js'

const tags = ['auth']
const PUBLIC = { public: true } as const

/**
 * Cadastro, login (senha, código por e-mail, duas etapas), sessões, senha e pareamento.
 * Respostas 202/204 não têm corpo: pedidos que não podem revelar se o e-mail existe
 * (cadastro, esqueci a senha, código por e-mail) respondem sempre igual.
 */
export const authRoutes: FastifyPluginAsyncZod<{
  auth: AuthUseCases
  cookies: SessionCookieOptions
}> = async (app, { auth, cookies }) => {
  /** Login concluído: tokens (refresh no cookie para o web) ou o desafio das duas etapas. */
  const loginReply = (
    request: FastifyRequest,
    reply: FastifyReply,
    result: TokenPair | MfaChallengeResult,
  ) =>
    'mfaRequired' in result
      ? result
      : deliverTokens(request, reply, result, cookies)

  app.post(
    '/auth/signup',
    {
      config: PUBLIC,
      preHandler: rateLimited(app, RATE_RULES.signupPerIp),
      schema: {
        response: { 202: noContent },
        tags,
        summary: 'Cadastro (sempre 202, exista ou não o e-mail)',
        body: z.object({
          name: nameField,
          email: emailField,
          password: passwordField,
        }),
      },
    },
    async (request, reply) => {
      await auth.signUp.execute(request.body)
      return reply.code(202).send()
    },
  )

  app.post(
    '/auth/verify-email',
    {
      config: PUBLIC,
      schema: {
        response: { 204: noContent },
        tags,
        summary: 'Confirma o e-mail com o token do link',
        body: z.object({ token: tokenField }),
      },
    },
    async (request, reply) => {
      await auth.verifyEmail.execute(request.body)
      return reply.code(204).send()
    },
  )

  app.post(
    '/auth/verify-email/resend',
    {
      preHandler: rateLimited(app, RATE_RULES.resendVerificationPerUser),
      schema: {
        response: { 202: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Reenvia a confirmação',
      },
    },
    async (request, reply) => {
      await auth.resendEmailVerification.execute({
        userId: request.auth.userId,
      })
      return reply.code(202).send()
    },
  )

  app.post(
    '/auth/login',
    {
      config: PUBLIC,
      preHandler: rateLimited(
        app,
        RATE_RULES.loginPerEmailAndIp,
        RATE_RULES.loginPerIp,
      ),
      schema: {
        tags,
        summary:
          'Login com senha (só computador); com duas etapas, devolve o desafio',
        body: z.object({
          email: emailField,
          password: passwordField,
          deviceName: deviceNameField,
          deviceKind: z.literal('desktop').optional(),
        }),
        response: { 200: loginResponse },
      },
    },
    async (request, reply) =>
      loginReply(
        request,
        reply,
        await auth.login.execute({
          email: request.body.email,
          password: request.body.password,
          deviceName: request.body.deviceName,
          ip: request.ip,
        }),
      ),
  )

  app.post(
    '/auth/login/code/request',
    {
      config: PUBLIC,
      preHandler: rateLimited(
        app,
        RATE_RULES.loginCodeRequestPerEmail,
        RATE_RULES.loginCodeRequestPerIp,
      ),
      schema: {
        response: { 202: noContent },
        tags,
        summary: 'Pede o código de 6 dígitos por e-mail (sempre 202)',
        body: z.object({ email: emailField, deviceName: deviceNameField }),
      },
    },
    async (request, reply) => {
      await auth.requestLoginCode.execute({ ...request.body, ip: request.ip })
      return reply.code(202).send()
    },
  )

  app.post(
    '/auth/login/code/verify',
    {
      config: PUBLIC,
      preHandler: rateLimited(app, RATE_RULES.loginCodeVerifyPerIp),
      schema: {
        tags,
        summary: 'Entra com o código do e-mail',
        body: z.object({
          email: emailField,
          code: sixDigitCodeField,
          deviceName: deviceNameField,
        }),
        response: { 200: loginResponse },
      },
    },
    async (request, reply) =>
      loginReply(
        request,
        reply,
        await auth.verifyLoginCode.execute({ ...request.body, ip: request.ip }),
      ),
  )

  app.post(
    '/auth/refresh',
    {
      config: PUBLIC,
      schema: {
        tags,
        summary:
          'Troca o refresh token por um par novo (apps: no corpo; web: cookie cap_refresh, só da origem liberada)',
        body: z.object({ refreshToken: tokenField.optional() }).nullish(),
        response: { 200: tokenPairResponse },
      },
    },
    async (request, reply) => {
      const refreshToken = refreshTokenOf(
        request,
        request.body?.refreshToken,
        cookies,
      )
      if (refreshToken === undefined) {
        throw new AuthError(
          'invalid_token',
          'Entre na sua conta para continuar.',
        )
      }
      try {
        const pair = await auth.refreshSession.execute({ refreshToken })
        return deliverTokens(request, reply, pair, cookies)
      } catch (error) {
        // sessão que acabou: o cookie não serve mais
        if (error instanceof AuthError) clearRefreshCookie(reply, cookies)
        throw error
      }
    },
  )

  app.post(
    '/auth/logout',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Encerra a sessão atual (e apaga o cookie do refresh do web)',
      },
    },
    async (request, reply) => {
      await auth.logout.execute({ sessionId: request.auth.sessionId })
      clearRefreshCookie(reply, cookies)
      return reply.code(204).send()
    },
  )

  app.get(
    '/auth/sessions',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Aparelhos conectados',
        response: {
          200: z.object({
            sessions: z.array(
              z.object({
                id: z.string(),
                deviceName: z.string(),
                deviceKind: z.enum(['desktop', 'mobile']),
                lastUsedAt: z.string(),
                current: z.boolean(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const sessions = await auth.listSessions.execute({
        userId: request.auth.userId,
        currentSessionId: request.auth.sessionId,
      })
      return {
        sessions: sessions.map((session) => ({
          ...session,
          lastUsedAt: session.lastUsedAt.toISOString(),
        })),
      }
    },
  )

  app.patch(
    '/auth/sessions/:id',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Renomeia um aparelho próprio',
        params: z.object({ id: idParam }),
        body: z.object({ deviceName: deviceNameField }),
      },
    },
    async (request, reply) => {
      await auth.renameSession.execute({
        userId: request.auth.userId,
        sessionId: request.params.id,
        deviceName: request.body.deviceName,
      })
      return reply.code(204).send()
    },
  )

  app.delete(
    '/auth/sessions/:id',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Desconecta um aparelho próprio (alheio → 404)',
        params: z.object({ id: idParam }),
      },
    },
    async (request, reply) => {
      await auth.revokeSession.execute({
        userId: request.auth.userId,
        sessionId: request.params.id,
      })
      return reply.code(204).send()
    },
  )

  app.delete(
    '/auth/sessions',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Desconecta todos os outros aparelhos (?scope=others)',
        querystring: z.object({ scope: z.literal('others') }),
        response: { 200: z.object({ revoked: z.number().int() }) },
      },
    },
    async (request) =>
      auth.revokeOtherSessions.execute({
        userId: request.auth.userId,
        currentSessionId: request.auth.sessionId,
      }),
  )

  app.post(
    '/auth/password/forgot',
    {
      config: PUBLIC,
      preHandler: rateLimited(app, RATE_RULES.forgotPasswordPerEmail),
      schema: {
        response: { 202: noContent },
        tags,
        summary: 'Pede o link de redefinição (sempre 202)',
        body: z.object({ email: emailField }),
      },
    },
    async (request, reply) => {
      await auth.forgotPassword.execute(request.body)
      return reply.code(202).send()
    },
  )

  app.post(
    '/auth/password/reset',
    {
      config: PUBLIC,
      schema: {
        response: { 204: noContent },
        tags,
        summary: 'Troca a senha com o token do link; derruba todas as sessões',
        body: z.object({ token: tokenField, newPassword: passwordField }),
      },
    },
    async (request, reply) => {
      await auth.resetPassword.execute(request.body)
      return reply.code(204).send()
    },
  )

  app.post(
    '/auth/password/change',
    {
      preHandler: rateLimited(app, RATE_RULES.changePasswordPerUser),
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Troca a senha com a atual; derruba as outras sessões',
        body: z.object({
          currentPassword: passwordField,
          newPassword: passwordField,
        }),
        response: {
          200: z.object({
            revoked: z
              .number()
              .int()
              .describe('Quantos outros aparelhos ativos saíram'),
          }),
        },
      },
    },
    async (request) =>
      auth.changePassword.execute({
        userId: request.auth.userId,
        sessionId: request.auth.sessionId,
        ...request.body,
      }),
  )

  app.post(
    '/auth/pairing',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Gera o código do QR para parear o celular (2 min)',
        response: {
          201: z.object({
            pairingId: z.string(),
            code: z.string(),
            expiresAt: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const pairing = await auth.startPairing.execute({
        userId: request.auth.userId,
        sessionId: request.auth.sessionId,
      })
      return reply.code(201).send({
        ...pairing,
        expiresAt: pairing.expiresAt.toISOString(),
      })
    },
  )

  app.get(
    '/auth/pairing/:id',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Situação do pareamento (o computador consulta a cada 2 s)',
        params: z.object({ id: idParam }),
        response: {
          200: z.object({
            status: z.enum(['pending', 'paired', 'expired']),
            deviceName: z.string().optional(),
          }),
        },
      },
    },
    async (request) =>
      auth.getPairingStatus.execute({
        userId: request.auth.userId,
        pairingId: request.params.id,
      }),
  )

  app.post(
    '/auth/pairing/redeem',
    {
      config: PUBLIC,
      preHandler: rateLimited(app, RATE_RULES.redeemPairingPerIp),
      schema: {
        tags,
        summary: 'O celular troca o código do QR por uma sessão',
        body: z.object({ code: tokenField, deviceName: deviceNameField }),
        response: { 200: tokenPairResponse },
      },
    },
    async (request) => auth.redeemPairing.execute(request.body),
  )

  app.post(
    '/auth/2fa/setup',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Começa a ligar as duas etapas (segredo pendente)',
        body: z.object({ currentPassword: passwordField }),
        response: {
          200: z.object({ otpauthUri: z.string(), secret: z.string() }),
        },
      },
      preHandler: rateLimited(app, RATE_RULES.twoFactorSetupPerUser),
    },
    async (request) =>
      auth.setupTwoFactor.execute({
        userId: request.auth.userId,
        currentPassword: request.body.currentPassword,
      }),
  )

  const recoveryCodesResponse = z.object({ recoveryCodes: z.array(z.string()) })

  app.post(
    '/auth/2fa/enable',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Liga as duas etapas; devolve os 10 códigos de recuperação (uma vez)',
        body: z.object({ code: sixDigitCodeField }),
        response: { 200: recoveryCodesResponse },
      },
      preHandler: rateLimited(app, RATE_RULES.twoFactorEnablePerUser),
    },
    async (request) =>
      auth.enableTwoFactor.execute({
        userId: request.auth.userId,
        code: request.body.code,
      }),
  )

  app.post(
    '/auth/2fa/verify',
    {
      config: PUBLIC,
      preHandler: rateLimited(app, RATE_RULES.verifyTwoFactorPerIp),
      schema: {
        tags,
        summary:
          'Segunda etapa do login: código do app ou de recuperação (um dos dois)',
        body: z
          .object({
            challengeToken: tokenField,
            code: sixDigitCodeField.optional(),
            recoveryCode: recoveryCodeField.optional(),
            deviceName: deviceNameField,
          })
          .refine(
            (body) =>
              (body.code === undefined) !== (body.recoveryCode === undefined),
            {
              error: 'Envie o código do app ou um código de recuperação.',
              path: ['code'],
            },
          ),
        response: { 200: tokenPairResponse },
      },
    },
    async (request, reply) => {
      const { challengeToken, code, recoveryCode, deviceName } = request.body
      const base = { challengeToken, deviceName, ip: request.ip }
      const pair = await auth.verifyTwoFactor.execute(
        code === undefined
          ? { ...base, recoveryCode: recoveryCode! }
          : { ...base, code },
      )
      return deliverTokens(request, reply, pair, cookies)
    },
  )

  app.post(
    '/auth/2fa/recovery-codes',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Gera 10 códigos de recuperação novos (invalida os antigos)',
        body: z.object({ code: sixDigitCodeField }),
        response: { 200: recoveryCodesResponse },
      },
      preHandler: rateLimited(app, RATE_RULES.recoveryCodesPerUser),
    },
    async (request) =>
      auth.regenerateRecoveryCodes.execute({
        userId: request.auth.userId,
        code: request.body.code,
      }),
  )

  app.post(
    '/auth/2fa/disable',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Desliga as duas etapas',
        body: z.object({
          currentPassword: passwordField,
          code: sixDigitCodeField,
        }),
      },
      preHandler: rateLimited(app, RATE_RULES.twoFactorDisablePerUser),
    },
    async (request, reply) => {
      await auth.disableTwoFactor.execute({
        userId: request.auth.userId,
        ...request.body,
      })
      return reply.code(204).send()
    },
  )

  app.get(
    '/me',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'A pessoa, as empresas dela (papel e projetos) e o estado das duas etapas',
        response: {
          200: z.object({
            user: z.object({
              id: z.string(),
              name: z.string(),
              email: z.string(),
              emailVerified: z.boolean(),
            }),
            companies: z.array(
              z.object({
                companyId: z.string(),
                name: z.string(),
                role: z.enum(['owner', 'admin', 'member']),
                projectIds: z.array(z.string()),
              }),
            ),
            twoFactor: z.object({
              enabled: z.boolean(),
              recoveryCodesLeft: z.number().int().nonnegative(),
            }),
          }),
        },
      },
    },
    async (request) => auth.getMe.execute({ userId: request.auth.userId }),
  )
}
