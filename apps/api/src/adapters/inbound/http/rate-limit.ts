import type { FastifyInstance, FastifyRequest } from 'fastify'

import { normalizeEmail } from '@capricorn/auth'

import { TooManyRequestsError } from './error-handler.js'

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

export interface RateRule {
  readonly max: number
  /** Janela em milissegundos. */
  readonly timeWindow: number
  /** Chave do contador; o corpo já chega validado (o hook roda em `preHandler`). */
  readonly key: (request: FastifyRequest) => string
}

/**
 * Hook `preHandler` que conta a requisição em cada regra (cada uma com o próprio contador) e,
 * se alguma estourou, responde 429 com `Retry-After`. Roda depois da validação porque algumas
 * chaves vêm do corpo (e-mail). Atrás de proxy, `request.ip` só é o IP real com `TRUST_PROXY` apontando para o proxy.
 */
export function rateLimited(app: FastifyInstance, ...rules: RateRule[]) {
  const limiters = rules.map((rule) =>
    app.createRateLimit({
      max: rule.max,
      timeWindow: rule.timeWindow,
      keyGenerator: rule.key,
    }),
  )
  return async (request: FastifyRequest): Promise<void> => {
    let retryAfterSeconds = 0
    for (const limiter of limiters) {
      const result = await limiter(request)
      // `isAllowed` só é true para chaves na allowList (não usamos); aí não há contagem.
      if (!result.isAllowed && result.isExceeded) {
        retryAfterSeconds = Math.max(retryAfterSeconds, result.ttlInSeconds)
      }
    }
    if (retryAfterSeconds > 0) throw new TooManyRequestsError(retryAfterSeconds)
  }
}

const byIp = (request: FastifyRequest) => request.ip
const byEmail = (request: FastifyRequest) =>
  normalizeEmail((request.body as { email: string }).email)
const byUser = (request: FastifyRequest) => request.auth.userId

/** Limites das rotas de auth (spec §7.4; tabela da Task 14). */
export const RATE_RULES = {
  signupPerIp: { max: 10, timeWindow: HOUR_MS, key: byIp },
  resendVerificationPerUser: { max: 3, timeWindow: HOUR_MS, key: byUser },
  loginPerEmailAndIp: {
    max: 5,
    timeWindow: 15 * MINUTE_MS,
    key: (request) => `${byEmail(request)}|${request.ip}`,
  },
  loginPerIp: { max: 20, timeWindow: 15 * MINUTE_MS, key: byIp },
  loginCodeRequestPerEmail: {
    max: 3,
    timeWindow: 15 * MINUTE_MS,
    key: byEmail,
  },
  loginCodeRequestPerIp: { max: 20, timeWindow: HOUR_MS, key: byIp },
  loginCodeVerifyPerIp: { max: 20, timeWindow: 15 * MINUTE_MS, key: byIp },
  forgotPasswordPerEmail: { max: 3, timeWindow: HOUR_MS, key: byEmail },
  changePasswordPerUser: { max: 5, timeWindow: 15 * MINUTE_MS, key: byUser },
  /** Mesma regra da troca de senha: as duas pedem a senha atual. */
  twoFactorSetupPerUser: { max: 5, timeWindow: 15 * MINUTE_MS, key: byUser },
  twoFactorDisablePerUser: { max: 5, timeWindow: 15 * MINUTE_MS, key: byUser },
  /** Pedem um código TOTP de quem já está logado: mesmo teto, para não virar adivinhação. */
  twoFactorEnablePerUser: { max: 5, timeWindow: 15 * MINUTE_MS, key: byUser },
  recoveryCodesPerUser: { max: 5, timeWindow: 15 * MINUTE_MS, key: byUser },
  redeemPairingPerIp: { max: 10, timeWindow: MINUTE_MS, key: byIp },
  /** Rota pública que confere um token: mesmo teto das demais, para não virar adivinhação. */
  invitePreviewPerIp: { max: 20, timeWindow: 15 * MINUTE_MS, key: byIp },
  verifyTwoFactorPerIp: { max: 20, timeWindow: 15 * MINUTE_MS, key: byIp },
} satisfies Record<string, RateRule>
