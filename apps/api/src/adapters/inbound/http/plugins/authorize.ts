import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'

import { AuthError, type MembershipRepository } from '@capricorn/auth'
import {
  defineAbilityForPerson,
  type PersonAbility,
  type PersonContext,
} from '@capricorn/authz'

import { isPublicRoute } from './authenticate.js'

declare module 'fastify' {
  interface FastifyRequest {
    /** Papel da pessoa na empresa da rota. Só em `/companies/:companyId/*`. */
    person: PersonContext
    /** Regras CASL da pessoa na empresa da rota. Só em `/companies/:companyId/*`. */
    ability: PersonAbility
    /** Id do vínculo da pessoa com a empresa da rota. Só em `/companies/:companyId/*`. */
    membershipId: string
  }
}

export interface AuthorizeOptions {
  readonly memberships: Pick<MembershipRepository, 'findByUserAndCompany'>
}

const COMPANY_ROUTE = '/companies/:companyId'
const COMPANY_PREFIX = '/companies/'

function companyIdOf(request: FastifyRequest): string | null {
  const url = request.routeOptions.url ?? ''
  if (url !== COMPANY_ROUTE && !url.startsWith(`${COMPANY_ROUTE}/`)) {
    return null
  }
  return (request.params as { companyId: string }).companyId
}

/**
 * Em rotas `/companies/:companyId/*`, carrega o vínculo da pessoa com a empresa direto do banco
 * (sem cache) e põe `request.person` e `request.ability`. Sem vínculo → 404, para não revelar
 * que a empresa existe. Depende do plugin `authenticate`.
 *
 * Toda rota abaixo de `/companies/` precisa usar o parâmetro `:companyId` (o plugin recusa
 * o registro de `/companies/:id/...`, que escaparia da checagem de vínculo).
 */
const authorizePlugin: FastifyPluginAsync<AuthorizeOptions> = async (
  app,
  { memberships },
) => {
  app.decorateRequest('person', null as unknown as PersonContext)
  app.decorateRequest('ability', null as unknown as PersonAbility)
  app.decorateRequest('membershipId', '')

  app.addHook('onRoute', ({ url }) => {
    if (
      url.startsWith(COMPANY_PREFIX) &&
      url !== COMPANY_ROUTE &&
      !url.startsWith(`${COMPANY_ROUTE}/`)
    ) {
      throw new Error(
        `Rota ${url}: abaixo de /companies/ o parâmetro precisa ser :companyId.`,
      )
    }
  })

  app.addHook('onRequest', async (request) => {
    const companyId = companyIdOf(request)
    if (companyId === null || isPublicRoute(request)) return

    const membership = await memberships.findByUserAndCompany(
      request.auth.userId,
      companyId,
    )
    if (!membership) {
      throw new AuthError('not_found', 'Empresa não encontrada.')
    }
    request.person = {
      kind: 'person',
      userId: membership.userId,
      companyId: membership.companyId,
      role: membership.role,
      projectIds: membership.projectIds,
    }
    request.ability = defineAbilityForPerson(request.person)
    request.membershipId = membership.id
  })
}

export const authorize = fp(authorizePlugin, {
  name: 'authorize',
  fastify: '5.x',
  dependencies: ['authenticate'],
})
