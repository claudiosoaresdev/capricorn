import { createEnv } from '@t3-oss/env-core'
import { z } from 'zod'

import { invalidEnv } from './errors.ts'
import { type NodeEnv, nodeEnv } from './shared.ts'

export type MailTransportKind = 'resend' | 'ethereal' | 'memory'

/** Transporte de e-mail resolvido; mesmo formato do `TransportConfig` de `@capricorn/mailer`. */
export type MailConfig =
  | { kind: 'resend'; apiKey: string }
  | { kind: 'ethereal'; user?: string | undefined; pass?: string | undefined }
  | { kind: 'memory' }

/** Mesma regra do `normalizeEmail` de `@capricorn/auth` (trim + minúsculas). */
const normalizeEmail = (raw: string): string => raw.trim().toLowerCase()

const MIN_SECRET_BYTES = 32
const TOTP_KEY_BYTES = 32
const BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/** Porta padrão do app web (Next.js) em desenvolvimento. */
const DEFAULT_APP_URL = 'http://localhost:3000'
const DEFAULT_EMAIL_FROM = 'Capricorn <no-reply@capricorn.local>'

const DEFAULT_MAIL_TRANSPORT: Record<NodeEnv, MailTransportKind> = {
  production: 'resend',
  development: 'ethereal',
  test: 'memory',
}

/**
 * `true`/`false` ou a lista de IPs/CIDRs dos proxies. Número de saltos fica de fora: o Fastify
 * o trata como "não confia em ninguém" (um cliente direto falsificaria os saltos).
 */
export type TrustProxy = boolean | readonly string[]

const proxyAddress = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])

const trustProxy = z.string().transform((raw, ctx): TrustProxy => {
  const value = raw.trim().toLowerCase()
  if (value === 'true') return true
  if (value === 'false') return false
  const addresses = value.split(',').map((address) => address.trim())
  if (addresses.every((address) => proxyAddress.safeParse(address).success)) {
    return addresses
  }
  ctx.addIssue({
    code: 'custom',
    message:
      'TRUST_PROXY aceita true, false ou uma lista de IPs/CIDRs dos proxies separados por vírgula.',
  })
  return z.NEVER
})

/**
 * Lista de e-mails separados por vírgula, normalizados (trim + minúsculas) e sem repetição.
 * Vazia (o padrão) libera ninguém.
 */
const emailList = z.string().transform((raw, ctx): readonly string[] => {
  const emails = raw
    .split(',')
    .map(normalizeEmail)
    .filter((email) => email !== '')
  const invalid = emails.filter((email) => !z.email().safeParse(email).success)
  if (invalid.length > 0) {
    ctx.addIssue({
      code: 'custom',
      message: `AGENT_ALLOWED_EMAILS aceita só e-mails separados por vírgula; inválido: ${invalid.join(', ')}.`,
    })
    return z.NEVER
  }
  return [...new Set(emails)]
})

const secret = (name: string) =>
  z
    .string()
    .refine((value) => Buffer.byteLength(value, 'utf8') >= MIN_SECRET_BYTES, {
      message: `${name} precisa ter ao menos ${MIN_SECRET_BYTES} bytes.`,
    })

const server = {
  NODE_ENV: nodeEnv,
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3333),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGIN: z.string().default(DEFAULT_APP_URL),
  CLAUDE_BIN: z.string().default('claude'),
  CLAUDE_WORKDIR: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
  APP_URL: z.url({ protocol: /^https?$/ }).optional(),
  EMAIL_FROM: z.string().min(1).optional(),
  MAIL_TRANSPORT: z.enum(['resend', 'ethereal', 'memory']).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  ETHEREAL_USER: z.string().min(1).optional(),
  ETHEREAL_PASS: z.string().min(1).optional(),
  TRUST_PROXY: trustProxy.default(false),
  AGENT_ALLOWED_EMAILS: emailList.default([]),
  API_DOCS: z.enum(['true', 'false']).optional(),
  CODE_PEPPER: secret('CODE_PEPPER'),
  TOTP_ENCRYPTION_KEY: z
    .string()
    .refine(
      (value) =>
        BASE64.test(value) &&
        Buffer.from(value, 'base64').length === TOTP_KEY_BYTES,
      {
        message: `TOTP_ENCRYPTION_KEY precisa ser ${TOTP_KEY_BYTES} bytes em base64.`,
      },
    ),
}

/** Regras entre variáveis: transporte de e-mail resolvido e obrigatórias por contexto. */
const finalSchema = (shape: typeof server) =>
  z.object(shape).transform((env, ctx) => {
    const mailTransport =
      env.MAIL_TRANSPORT ?? DEFAULT_MAIL_TRANSPORT[env.NODE_ENV]
    const required = (name: string, value: unknown, reason: string) => {
      if (value === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: `${name} é obrigatório ${reason}.`,
        })
      }
    }
    if (mailTransport === 'resend') {
      required(
        'RESEND_API_KEY',
        env.RESEND_API_KEY,
        'com MAIL_TRANSPORT=resend',
      )
      required('EMAIL_FROM', env.EMAIL_FROM, 'com MAIL_TRANSPORT=resend')
    }
    if (env.NODE_ENV === 'production') {
      required('APP_URL', env.APP_URL, 'em produção')
    }
    const mail = mailConfigOf(mailTransport, env)
    // Sem `mail`, a falta já virou issue acima e o parse falha.
    if (mail === undefined) return z.NEVER
    return { ...env, mail }
  })

function mailConfigOf(
  kind: MailTransportKind,
  env: {
    readonly RESEND_API_KEY?: string | undefined
    readonly ETHEREAL_USER?: string | undefined
    readonly ETHEREAL_PASS?: string | undefined
  },
): MailConfig | undefined {
  switch (kind) {
    case 'resend':
      return env.RESEND_API_KEY === undefined
        ? undefined
        : { kind, apiKey: env.RESEND_API_KEY }
    case 'ethereal':
      return { kind, user: env.ETHEREAL_USER, pass: env.ETHEREAL_PASS }
    case 'memory':
      return { kind }
  }
}

export interface ApiConfig {
  readonly nodeEnv: NodeEnv
  readonly host: string
  readonly port: number
  readonly logLevel: string
  readonly corsOrigins: readonly string[]
  readonly claudeBin: string
  readonly claudeWorkdir: string | undefined
  readonly databaseUrl: string
  /** HS256, ao menos 32 bytes. */
  readonly jwtAccessSecret: string
  /** Origem do web: base dos links dos e-mails (`/confirm-email`, `/reset-password`, `/invites`, `/sign-in`, `/forgot-password`). */
  readonly appUrl: string
  readonly emailFrom: string
  /** Transporte de e-mail já resolvido (`MAIL_TRANSPORT` ou o padrão do `NODE_ENV`). */
  readonly mail: MailConfig
  /**
   * Em quem confiar para ler o IP real de `X-Forwarded-For` (API atrás de proxy). Em produção,
   * o endereço do servidor Next; assim um cliente que chama a API direto não falsifica o IP.
   */
  readonly trustProxy: TrustProxy
  /** Pepper do HMAC dos códigos curtos, ao menos 32 bytes. */
  readonly codePepper: string
  /** Chave AES-256-GCM dos segredos TOTP: 32 bytes em base64. */
  readonly totpEncryptionKey: string
  /**
   * E-mails (normalizados) que podem usar `/tasks*` e `/messages*`, que rodam código no host.
   * Vazia por padrão em todo ambiente: ninguém usa os agentes até alguém ser liberado.
   */
  readonly agentAllowedEmails: readonly string[]
  /**
   * Documentação OpenAPI (`/docs` e `/docs/json`). Padrão: ligada fora de produção e desligada em
   * produção (`API_DOCS=true` liga lá também).
   */
  readonly apiDocs: boolean
}

/** Valida as variáveis da API (apps/api) e monta a configuração. */
export function loadApiConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const parsed = createEnv({
    server,
    runtimeEnv: env,
    // a API só roda no Node; vazio continua sendo um valor (ex.: TRUST_PROXY= é recusado)
    isServer: true,
    onValidationError: invalidEnv,
    createFinalSchema: finalSchema,
  })
  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL,
    corsOrigins: parsed.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    claudeBin: parsed.CLAUDE_BIN,
    claudeWorkdir: parsed.CLAUDE_WORKDIR,
    databaseUrl: parsed.DATABASE_URL,
    jwtAccessSecret: parsed.JWT_ACCESS_SECRET,
    appUrl: parsed.APP_URL ?? DEFAULT_APP_URL,
    emailFrom: parsed.EMAIL_FROM ?? DEFAULT_EMAIL_FROM,
    mail: parsed.mail,
    trustProxy: parsed.TRUST_PROXY,
    codePepper: parsed.CODE_PEPPER,
    totpEncryptionKey: parsed.TOTP_ENCRYPTION_KEY,
    agentAllowedEmails: parsed.AGENT_ALLOWED_EMAILS,
    apiDocs:
      parsed.API_DOCS === undefined
        ? parsed.NODE_ENV !== 'production'
        : parsed.API_DOCS === 'true',
  }
}
