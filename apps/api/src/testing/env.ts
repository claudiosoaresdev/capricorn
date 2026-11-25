/** Variáveis obrigatórias com valores válidos, para os specs montarem um `AppConfig`. */
export const REQUIRED_TEST_ENV = {
  DATABASE_URL: 'postgresql://capricorn:capricorn@localhost:5433/capricorn',
  JWT_ACCESS_SECRET: 'j'.repeat(32),
  CODE_PEPPER: 'p'.repeat(32),
  TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
} as const

export function testEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return { ...REQUIRED_TEST_ENV, ...overrides }
}
