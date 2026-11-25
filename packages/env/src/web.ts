import { z } from 'zod'

/** Variável vazia no .env conta como ausente. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

const serverEnvSchema = z
  .object({
    /** Base da API (apps/api). O BFF (/api/backend) e /api/session chamam aqui. */
    API_URL: z.url().default('http://localhost:3333'),
    /**
     * Origem pública deste app (ex.: `https://capricorn.app`). Usada na
     * checagem de mesma origem (CSRF) dos POST de /api/session e /api/backend.
     * Sem ela vale a origem da própria requisição (Host); defina atrás de
     * proxy que reescreve o Host. É também o APP_URL da API (links dos e-mails).
     */
    APP_URL: optional(z.url().transform((url) => new URL(url).origin)),
    /**
     * IP do cliente repassado à API (X-Forwarded-For). Use no máximo um:
     * - TRUSTED_IP_HEADER: cabeçalho que a plataforma grava e o cliente não
     *   controla (ex.: `x-real-ip` na Vercel);
     * - TRUSTED_PROXY_HOPS: n proxies confiáveis na frente do Next; o IP é a
     *   n-ésima entrada da direita do X-Forwarded-For recebido.
     * Sem nenhum, o cabeçalho não é repassado e a API vê o IP do servidor web
     * (limites por IP viram um só; aceitável em desenvolvimento).
     */
    TRUSTED_IP_HEADER: optional(
      z
        .string()
        .regex(/^[a-z0-9-]+$/i)
        .transform((name) => name.toLowerCase()),
    ),
    TRUSTED_PROXY_HOPS: optional(z.coerce.number().int().min(1).max(10)),
    /**
     * URL da API que o celular alcança, posta no QR do pareamento
     * (`capricorn://pair?code=…&api=…`). Sem ela vale a API_URL (serve quando
     * a API_URL já é pública).
     */
    PUBLIC_API_URL: optional(
      z.url().transform((url) => url.replace(/\/+$/, '')),
    ),
  })
  .transform((env) => ({
    ...env,
    PUBLIC_API_URL: env.PUBLIC_API_URL ?? env.API_URL.replace(/\/+$/, ''),
  }))
  .refine(
    (env) =>
      env.TRUSTED_IP_HEADER === undefined ||
      env.TRUSTED_PROXY_HOPS === undefined,
    {
      path: ['TRUSTED_IP_HEADER'],
      message: 'use TRUSTED_IP_HEADER ou TRUSTED_PROXY_HOPS, não os dois',
    },
  )

export type ServerEnv = z.infer<typeof serverEnvSchema>

/** Valida as variáveis do servidor; erro lista os nomes inválidos. */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source)
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.'))
    throw new Error(`Variáveis de ambiente inválidas: ${names.join(', ')}`)
  }
  return result.data
}

const ENV_NAMES = [
  'API_URL',
  'APP_URL',
  'TRUSTED_IP_HEADER',
  'TRUSTED_PROXY_HOPS',
  'PUBLIC_API_URL',
] as const
let cached: { key: string; env: ServerEnv } | undefined

/**
 * `parseServerEnv(process.env)` validado uma vez por processo; só valida de
 * novo se alguma das variáveis mudar (testes trocam o ambiente).
 */
export function serverEnv(): ServerEnv {
  const key = JSON.stringify(ENV_NAMES.map((name) => process.env[name]))
  if (cached?.key !== key) {
    cached = { key, env: parseServerEnv(process.env) }
  }
  return cached.env
}

/**
 * Aviso na subida em produção sem fonte confiável do IP do cliente: a API
 * passa a ver só o IP do servidor web e os limites por IP (login, código por
 * e-mail…) valem para todos os usuários juntos. Chamado na subida do servidor
 * (`src/instrumentation.ts`).
 */
export function warnIfNoClientIpSource(
  source: Record<string, string | undefined>,
  warn: (message: string) => void = console.warn,
): void {
  if (source.NODE_ENV !== 'production') return
  const env = parseServerEnv(source)
  if (env.TRUSTED_IP_HEADER || env.TRUSTED_PROXY_HOPS) return
  warn(
    '[capricorn/web] Nem TRUSTED_IP_HEADER nem TRUSTED_PROXY_HOPS definidos: o IP do cliente não é repassado à API e os limites por IP valem para todos juntos. Veja apps/web/README.md.',
  )
}
