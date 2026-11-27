import type { FastifyInstance, LightMyRequestResponse } from 'fastify'

import { createInMemoryAuthDeps } from '@capricorn/auth/testing'
import { loadApiConfig as loadConfig } from '@capricorn/env/api'
import { createMailer, InMemoryTransport } from '@capricorn/mailer'

import { buildApp } from '../adapters/inbound/http/build-app.js'
import { MailerAuthEmailSender } from '../adapters/outbound/email/mailer-auth-email-sender.adapter.js'
import { type Container, createContainer } from '../config/container.js'
import { testEnv } from './env.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from './in-memory-agent-repositories.js'

export type InMemoryAppDeps = ReturnType<typeof createTestAuthDeps>

function createTestAuthDeps(transport: InMemoryTransport, appUrl: string) {
  return createInMemoryAuthDeps({
    email: new MailerAuthEmailSender(
      createMailer({ transport, from: 'Capricorn <teste@capricorn.local>' }),
      appUrl,
    ),
  })
}

export interface TestApp {
  readonly app: FastifyInstance
  readonly deps: InMemoryAppDeps
  /** E-mails entregues (já renderizados), em ordem. */
  readonly transport: InMemoryTransport
  /** Projetos, runners, chats e execuções em memória. */
  readonly agents: InMemoryAgentRepositories
  readonly container: Container
  /** Todas as respostas vistas por `call`, para conferir o que nunca pode vazar. */
  readonly responses: LightMyRequestResponse[]
  call(options: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    url: string
    payload?: object
    token?: string
    headers?: Record<string, string>
  }): Promise<LightMyRequestResponse>
}

/** App completo com repositórios em memória e e-mails renderizados de verdade (transporte em memória). */
export async function buildTestApp(
  env: Record<string, string> = {},
  options: { sseHeartbeatMs?: number } = {},
): Promise<TestApp> {
  const config = loadConfig(
    testEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...env }),
  )
  const transport = new InMemoryTransport()
  const deps = createTestAuthDeps(transport, config.appUrl)
  const agents = createInMemoryAgentRepositories({ audit: deps.audit })
  const container = await createContainer(config, { authDeps: deps, agents })
  const app = await buildApp({ config, container, ...options })
  const responses: LightMyRequestResponse[] = []
  return {
    app,
    deps,
    transport,
    agents,
    container,
    responses,
    async call({ method, url, payload, token, headers = {} }) {
      const response = await app.inject({
        method,
        url,
        payload,
        headers: token
          ? { ...headers, authorization: `Bearer ${token}` }
          : headers,
      })
      responses.push(response)
      return response
    },
  }
}

export const PASSWORD = 'senha-bem-comprida'

/** Cadastra (e opcionalmente confirma o e-mail) e entra; devolve os tokens da sessão. */
export async function signUpAndLogin(
  t: TestApp,
  input: { name?: string; email: string; verify?: boolean },
): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
  await t.call({
    method: 'POST',
    url: '/auth/signup',
    payload: {
      name: input.name ?? 'Ana',
      email: input.email,
      password: PASSWORD,
    },
  })
  if (input.verify) {
    const token = lastLinkToken(t, 'verify')
    await t.call({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token },
    })
  }
  const login = await t.call({
    method: 'POST',
    url: '/auth/login',
    payload: { email: input.email, password: PASSWORD, deviceName: 'Mac' },
  })
  return login.json()
}

const LINK_PATHS = {
  verify: '/confirm-email',
  reset: '/reset-password',
  invite: '/invites',
} as const

/** Token do último link de e-mail (`/confirm-email`, `/reset-password`, `/invites` com `?token=`). */
export function lastLinkToken(
  t: TestApp,
  kind: keyof typeof LINK_PATHS,
): string {
  const path = LINK_PATHS[kind]
  const pattern = new RegExp(`${path}\\?token=([^\\s"&<)]+)`)
  for (const mail of [...t.transport.sent].reverse()) {
    const match = pattern.exec(mail.text)
    if (match) return decodeURIComponent(match[1]!)
  }
  throw new Error(`Nenhum e-mail com ${path}`)
}

/** Ana (dona, e-mail confirmado) com a empresa Acme. */
export async function ownerWithCompany(t: TestApp) {
  const ana = await signUpAndLogin(t, {
    email: 'ana@exemplo.com',
    verify: true,
  })
  const created = await t.call({
    method: 'POST',
    url: '/companies',
    token: ana.accessToken,
    payload: { name: ' Acme ' },
  })
  return { ana, companyId: created.json().companyId as string, created }
}

/** Convida bia@exemplo.com e devolve a resposta e o token do link do e-mail. */
export async function invite(
  t: TestApp,
  accessToken: string,
  companyId: string,
  role: 'admin' | 'member' = 'member',
) {
  const response = await t.call({
    method: 'POST',
    url: `/companies/${companyId}/invites`,
    token: accessToken,
    payload: { email: 'bia@exemplo.com', role },
  })
  return { response, token: lastLinkToken(t, 'invite') }
}
