import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

import { invalidEnv } from './errors.ts'
import { nodeEnv } from './shared.ts'

type Source = Record<string, string | undefined>

const server = {
  /**
   * Base da API (apps/api) para o servidor do Next: o next-auth chama aqui
   * login, código, duas etapas, convite com conta nova e a renovação; os
   * layouts, o `/me`.
   */
  API_URL: z.url().default('http://localhost:3333'),
  /**
   * Segredo do next-auth (criptografa o cookie da sessão, que guarda o
   * refresh token). Mínimo 32 caracteres: `openssl rand -base64 32`. O
   * next-auth recusa subir sem ele.
   */
  AUTH_SECRET: z.string().min(32).optional(),
  /**
   * IP do cliente repassado à API (X-Forwarded-For) nas chamadas que o
   * servidor do Next faz em nome do navegador (login, código, duas etapas,
   * renovação). Use no máximo um:
   * - TRUSTED_IP_HEADER: cabeçalho que a plataforma grava e o cliente não
   *   controla (ex.: `x-real-ip` na Vercel);
   * - TRUSTED_PROXY_HOPS: n proxies confiáveis na frente do Next; o IP é a
   *   n-ésima entrada da direita do X-Forwarded-For recebido.
   * Sem nenhum, o cabeçalho não é repassado e a API vê o IP do servidor web
   * (limites por IP viram um só; aceitável em desenvolvimento).
   */
  TRUSTED_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]+$/i)
    .transform((name) => name.toLowerCase())
    .optional(),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(1).max(10).optional(),
  /**
   * URL da API que o navegador e o celular alcançam: o axios do navegador
   * chama aqui (com o access token da sessão) e ela vai no QR do pareamento
   * (`capricorn://pair?code=…&api=…`). Sem ela vale a API_URL (serve quando
   * a API_URL já é pública).
   */
  PUBLIC_API_URL: z
    .url()
    .transform((url) => url.replace(/\/+$/, ''))
    .optional(),
}

const shared = { NODE_ENV: nodeEnv }

const ENV_NAMES = [...Object.keys(server), ...Object.keys(shared)]

/**
 * Variáveis do app web (Next), validadas com `@t3-oss/env-nextjs`. Todas são
 * do servidor: nenhuma NEXT_PUBLIC_* chega ao navegador. Erro lista os nomes
 * inválidos.
 */
export function createWebEnv(source: Source) {
  return createEnv({
    server,
    client: {},
    shared,
    // só o servidor lê estas variáveis; nos testes (jsdom) o código de
    // servidor também roda com `window` definido
    isServer: !('window' in globalThis) || source.NODE_ENV === 'test',
    runtimeEnv: Object.fromEntries(
      ENV_NAMES.map((name) => [name, source[name]]),
    ) as Record<keyof typeof server | keyof typeof shared, string | undefined>,
    emptyStringAsUndefined: true,
    onValidationError: invalidEnv,
    createFinalSchema: (shape, isServer) =>
      z
        .object(shape)
        .refine(
          (env) =>
            env.TRUSTED_IP_HEADER === undefined ||
            env.TRUSTED_PROXY_HOPS === undefined,
          {
            path: ['TRUSTED_IP_HEADER'],
            message: 'use TRUSTED_IP_HEADER ou TRUSTED_PROXY_HOPS, não os dois',
          },
        )
        .transform((env) => ({
          ...env,
          // no navegador só chegam as compartilhadas (sem API_URL); lá o t3
          // bloqueia a leitura das variáveis do servidor de qualquer forma
          PUBLIC_API_URL:
            env.PUBLIC_API_URL ??
            (isServer ? env.API_URL.replace(/\/+$/, '') : ''),
        })),
  })
}

export type ServerEnv = ReturnType<typeof createWebEnv>

let cached: { key: string; env: ServerEnv } | undefined

/**
 * `createWebEnv(process.env)` validado uma vez por processo; só valida de
 * novo se alguma das variáveis mudar (testes trocam o ambiente).
 */
export function serverEnv(): ServerEnv {
  const key = JSON.stringify(ENV_NAMES.map((name) => process.env[name]))
  if (cached?.key !== key) {
    cached = { key, env: createWebEnv(process.env) }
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
  source: Source,
  warn: (message: string) => void = console.warn,
): void {
  if (source.NODE_ENV !== 'production') return
  const env = createWebEnv(source)
  if (env.TRUSTED_IP_HEADER || env.TRUSTED_PROXY_HOPS) return
  warn(
    '[capricorn/web] Nem TRUSTED_IP_HEADER nem TRUSTED_PROXY_HOPS definidos: o IP do cliente não é repassado à API e os limites por IP valem para todos juntos. Veja apps/web/README.md.',
  )
}
