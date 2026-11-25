import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { AuthUseCases } from '../../../../config/container.js'
import { InvalidRequestError } from '../error-handler.js'
import { bearerTokenOf } from '../plugins/authenticate.js'
import { RATE_RULES, rateLimited } from '../rate-limit.js'
import { deliverTokens, type SessionCookieOptions } from '../session-cookie.js'
import {
  deviceNameField,
  nameField,
  passwordField,
  tokenField,
  tokenPairResponse,
} from './schemas.js'

/**
 * Prévia (`POST /invites/preview`, token no corpo para não ir à URL dos logs) e aceite de convite, com ou sem conta. Rota pública: com `Authorization: Bearer` válido a pessoa
 * logada entra na empresa (o e-mail precisa bater); sem ele, `name`, `password` e `deviceName`
 * criam a conta (já confirmada) e a sessão. Bearer inválido → 401, nunca vira cadastro.
 */
export const inviteRoutes: FastifyPluginAsyncZod<{
  auth: AuthUseCases
  cookies: SessionCookieOptions
}> = async (app, { auth, cookies }) => {
  app.post(
    '/invites/preview',
    {
      config: { public: true },
      preHandler: rateLimited(app, RATE_RULES.invitePreviewPerIp),
      schema: {
        tags: ['invites'],
        summary:
          'Prévia do convite pelo token (empresa, quem convidou, papel e e-mail do convidado)',
        body: z.object({ token: tokenField }),
        response: {
          200: z.object({
            companyName: z.string(),
            inviterName: z.string(),
            role: z.enum(['admin', 'member']),
            email: z.string(),
          }),
        },
      },
    },
    async (request) => auth.previewInvite.execute(request.body),
  )

  app.post(
    '/invites/accept',
    {
      config: { public: true },
      schema: {
        tags: ['invites'],
        summary:
          'Aceita o convite (logado: só o token; sem conta: nome, senha e aparelho)',
        body: z.object({
          token: tokenField,
          name: nameField.optional(),
          password: passwordField.optional(),
          deviceName: deviceNameField.optional(),
        }),
        response: {
          200: z.object({
            membershipId: z.string(),
            /** Só quando a conta foi criada agora. */
            tokens: tokenPairResponse.optional(),
          }),
        },
      },
    },
    async (request, reply) => {
      const { token, name, password, deviceName } = request.body
      const accessToken = bearerTokenOf(request)
      if (accessToken !== null) {
        const { userId } = await auth.authenticateAccessToken.execute({
          accessToken,
        })
        return auth.acceptInvite.execute({ token, userId })
      }
      if (
        name === undefined ||
        password === undefined ||
        deviceName === undefined
      ) {
        throw new InvalidRequestError(
          'Entre na sua conta para aceitar o convite, ou informe nome, senha e aparelho para criar uma.',
        )
      }
      const accepted = await auth.acceptInvite.execute({
        token,
        newUser: { name, password },
        deviceName,
      })
      // conta nova: a sessão vem junto (o refresh no cookie para o web)
      return accepted.tokens
        ? {
            ...accepted,
            tokens: deliverTokens(request, reply, accepted.tokens, cookies),
          }
        : accepted
    },
  )
}
