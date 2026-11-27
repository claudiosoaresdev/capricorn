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
