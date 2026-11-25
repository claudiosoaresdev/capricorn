import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'

import { AuthError, normalizeEmail, type UserRepository } from '@capricorn/auth'

export interface AgentAccessOptions {
  readonly users: Pick<UserRepository, 'findById'>
  /** E-mails já normalizados (`AGENT_ALLOWED_EMAILS`). Vazia: ninguém entra. */
  readonly allowedEmails: readonly string[]
}

const AGENT_PREFIXES = ['/tasks', '/messages'] as const

function isAgentRoute(url: string | undefined): boolean {
  if (url === undefined) return false
  return AGENT_PREFIXES.some(
    (prefix) => url === prefix || url.startsWith(`${prefix}/`),
  )
}

/** Mesma mensagem para "não confirmado" e "fora da lista": não revela quem está liberado. */
const denied = () =>
  new AuthError('forbidden', 'Você não tem acesso aos agentes.')

/**
 * As rotas dos agentes (`/tasks*`, `/messages*`) rodam o Claude Code no host. Além do token,
 * exigem e-mail confirmado e presente em `AGENT_ALLOWED_EMAILS`; senão 403. Lê o usuário do
 * repositório a cada requisição (sem cache), então tirar alguém da lista ou do banco vale na
 * hora (a lista muda com o restart). Depende do plugin `authenticate`.
 *
 * Rotas públicas nesses prefixos são recusadas no registro: sem `request.auth`, escapariam.
 */
const agentAccessPlugin: FastifyPluginAsync<AgentAccessOptions> = async (
  app,
  { users, allowedEmails },
) => {
  const allowed = new Set(allowedEmails)

  app.addHook('onRoute', ({ url, config }) => {
    if (isAgentRoute(url) && config?.public === true) {
      throw new Error(`Rota ${url}: rotas dos agentes não podem ser públicas.`)
    }
  })

  app.addHook('onRequest', async (request) => {
    // Rota pública aqui não existe (o `onRoute` recusa), então `request.auth` está sempre lá.
    if (!isAgentRoute(request.routeOptions.url)) return
    const user = await users.findById(request.auth.userId)
    if (
      !user ||
      user.emailVerifiedAt === null ||
      !allowed.has(normalizeEmail(user.email))
    ) {
      throw denied()
    }
  })
}

export const agentAccess = fp(agentAccessPlugin, {
  name: 'agent-access',
  fastify: '5.x',
  dependencies: ['authenticate'],
})
