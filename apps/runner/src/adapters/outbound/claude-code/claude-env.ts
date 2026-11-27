/** Variáveis que o `claude` recebe do runner; o resto (segredos, credenciais) fica de fora. */
const ALLOWED = new Set([
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'TMPDIR',
  'TERM',
  // Windows
  'APPDATA',
  'LOCALAPPDATA',
  'USERPROFILE',
  'SystemRoot',
])
const ALLOWED_PREFIXES = ['LC_', 'XDG_']

const allowed = (key: string) =>
  ALLOWED.has(key) || ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix))

/**
 * Ambiente do `claude`: só o básico do sistema (allowlist). Nada de credencial da
 * Anthropic (login só pelo terminal) nem segredo que esteja no ambiente do runner.
 */
export function claudeEnv(
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && allowed(key)) env[key] = value
  }
  return env
}

/**
 * Credenciais e desvios de conta que nunca podem chegar ao `claude`, mesmo que o ambiente de quem monta o
 * processo os herde (o `ai-sdk-provider-claude-code` herda todo `ANTHROPIC_*`, `CLAUDE_*`, `AWS_*` e `GOOGLE_*`).
 */
const ALWAYS_REMOVED = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_CUSTOM_HEADERS',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
]

/**
 * A mesma política do {@link claudeEnv}, no formato de "por cima" do `env` do `ai-sdk-provider-claude-code`
 * (que monta o ambiente a partir do `process.env` e aplica isto por cima; `undefined` remove a variável):
 * mantém a allowlist de `source` e remove todo o resto, inclusive o que só existe em `inherited` (o ambiente
 * de onde o provider herda), começando pelas credenciais da Anthropic. Resultado: o `claude` do
 * cérebro só usa o login do terminal (`~/.claude`), como o da tool `claude_code`.
 */
export function claudeEnvOverrides(
  source: NodeJS.ProcessEnv = process.env,
  inherited: NodeJS.ProcessEnv = process.env,
): Record<string, string | undefined> {
  const overrides: Record<string, string | undefined> = {}
  for (const key of ALWAYS_REMOVED) overrides[key] = undefined
  // o provider herda do `process.env` de verdade: o que não veio de `source` também sai
  for (const key of Object.keys(inherited)) overrides[key] = undefined
  for (const [key, value] of Object.entries(source)) {
    if (!allowed(key)) overrides[key] = undefined
    else if (value !== undefined) overrides[key] = value
  }
  return overrides
}
