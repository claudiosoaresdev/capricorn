/** Variáveis que fariam o `claude` autenticar por chave em vez do login do terminal. */
const ANTHROPIC_CREDENTIALS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
]

/** Ambiente do `claude`: o do runner, sem credencial da Anthropic (login só pelo terminal). */
export function claudeEnv(
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env = { ...source }
  for (const key of ANTHROPIC_CREDENTIALS) delete env[key]
  return env
}
