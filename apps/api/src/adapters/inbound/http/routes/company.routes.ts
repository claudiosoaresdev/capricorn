import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { AuthUseCases } from '../../../../config/container.js'
import {
  bearerSecurity,
  emailField,
  idParam,
  nameField,
  noContent,
} from './schemas.js'

const tags = ['companies']
const companyParams = z.object({ companyId: idParam })
const inviteRole = z.enum(['admin', 'member'], {
  error: 'Papel deve ser admin ou member.',
})

/**
 * Empresas, convites e membros. Abaixo de `/companies/:companyId` o plugin `authorize` já
 * carregou `request.person` (sem vínculo → 404); os casos de uso conferem a permissão.
 */
export const companyRoutes: FastifyPluginAsyncZod<{
  auth: AuthUseCases
}> = async (app, { auth }) => {
  app.post(
    '/companies',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cria a empresa (quem cria vira Dono; a Capri vem junto)',
        body: z.object({ name: nameField }),
        response: {
          201: z.object({ companyId: z.string(), membershipId: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const created = await auth.createCompany.execute({
        userId: request.auth.userId,
        name: request.body.name,
      })
      return reply.code(201).send(created)
    },
  )

  app.post(
    '/companies/:companyId/invites',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Convida por e-mail (Dono/Admin com e-mail confirmado)',
        params: companyParams,
        body: z.object({
          email: emailField,
          role: inviteRole,
          projectIds: z.array(idParam).default([]),
        }),
        response: { 201: z.object({ inviteId: z.string() }) },
      },
    },
    async (request, reply) => {
      const created = await auth.createInvite.execute({
        actor: request.person,
        ...request.body,
      })
      return reply.code(201).send(created)
    },
  )

  app.get(
    '/companies/:companyId/invites',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Convites pendentes',
        params: companyParams,
        response: {
          200: z.object({
            invites: z.array(
              z.object({
                inviteId: z.string(),
                email: z.string(),
                role: z.enum(['admin', 'member']),
                projectIds: z.array(z.string()),
                expiresAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const invites = await auth.listInvites.execute({ actor: request.person })
      return {
        invites: invites.map((invite) => ({
          ...invite,
          expiresAt: invite.expiresAt.toISOString(),
        })),
      }
    },
  )

  app.delete(
    '/companies/:companyId/invites/:inviteId',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Revoga um convite pendente',
        params: companyParams.extend({ inviteId: idParam }),
      },
    },
    async (request, reply) => {
      await auth.revokeInvite.execute({
        actor: request.person,
        inviteId: request.params.inviteId,
      })
      return reply.code(204).send()
    },
  )

  app.get(
    '/companies/:companyId/memberships',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Pessoas da empresa',
        params: companyParams,
        response: {
          200: z.object({
            members: z.array(
              z.object({
                membershipId: z.string(),
                name: z.string(),
                email: z.string(),
                role: z.enum(['owner', 'admin', 'member']),
                projectIds: z.array(z.string()),
                isYou: z.boolean(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => ({
      members: await auth.listMembers.execute({ actor: request.person }),
    }),
  )

  const membershipParams = companyParams.extend({ membershipId: idParam })

  app.patch(
    '/companies/:companyId/memberships/:membershipId',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Troca o papel de alguém',
        params: membershipParams,
        body: z.object({
          role: z.enum(['owner', 'admin', 'member'], {
            error: 'Papel deve ser owner, admin ou member.',
          }),
        }),
      },
    },
    async (request, reply) => {
      await auth.changeMemberRole.execute({
        actor: request.person,
        membershipId: request.params.membershipId,
        role: request.body.role,
      })
      return reply.code(204).send()
    },
  )

  app.delete(
    '/companies/:companyId/memberships/:membershipId',
    {
      schema: {
        response: { 204: noContent },
        tags,
        security: bearerSecurity,
        summary: 'Remove alguém da empresa',
        params: membershipParams,
      },
    },
    async (request, reply) => {
      await auth.removeMember.execute({
        actor: request.person,
        membershipId: request.params.membershipId,
      })
      return reply.code(204).send()
    },
  )
}
