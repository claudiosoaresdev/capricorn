import { z } from 'zod'

const serverEnvSchema = z.object({
  /** Base da API (apps/api). Destino do proxy /api/backend e do next-auth. */
  API_URL: z.url().default('http://localhost:3333'),
  /** Origem deste app. */
  NEXTAUTH_URL: z.url().optional(),
  // TODO(W2): obrigatório quando o next-auth entrar.
  NEXTAUTH_SECRET: z.string().min(32).optional(),
})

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
