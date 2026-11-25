import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

import { invalidEnv } from './errors.ts'
import { nodeEnv } from './shared.ts'

type Source = Record<string, string | undefined>

const server = {
  /**
   * URL da API que o navegador e o celular alcançam: o axios do navegador
   * chama aqui (access token no `Authorization`, refresh no cookie httpOnly
   * da API) e ela vai no QR do pareamento (`capricorn://pair?code=…&api=…`).
   * O servidor do Next não chama a API.
   */
  PUBLIC_API_URL: z
    .url()
    .default('http://localhost:3333')
    .transform((url) => url.replace(/\/+$/, '')),
}

const shared = { NODE_ENV: nodeEnv }

const ENV_NAMES = [...Object.keys(server), ...Object.keys(shared)]

/**
 * Variáveis do app web (Next), validadas com `@t3-oss/env-nextjs`. Lidas só
 * no servidor (o layout passa a URL da API para o navegador): nenhuma
 * NEXT_PUBLIC_*. Erro lista os nomes inválidos.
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
