import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3333),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5174'),
  CLAUDE_BIN: z.string().default('claude'),
  CLAUDE_WORKDIR: z.string().optional(),
})

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production'
  readonly host: string
  readonly port: number
  readonly logLevel: string
  readonly corsOrigins: readonly string[]
  readonly claudeBin: string
  readonly claudeWorkdir: string | undefined
}

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const parsed = envSchema.parse(env)
  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL,
    corsOrigins: parsed.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    claudeBin: parsed.CLAUDE_BIN,
    claudeWorkdir: parsed.CLAUDE_WORKDIR,
  }
}
