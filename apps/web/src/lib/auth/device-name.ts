/** Mesmo limite da API (DEVICE_NAME_MAX_CHARS em packages/auth). */
export const DEVICE_NAME_MAX_CHARS = 40

type UserAgentParts = { browser: string | null; os: string | null }

// ordem importa: Edge e Opera também dizem "Chrome"; Chrome também diz "Safari"
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\b(OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(Firefox|FxiOS)\//, 'Firefox'],
  [/\b(Chrome|CriOS)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
]

const SYSTEMS: [RegExp, string][] = [
  [/\b(iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
]

function firstMatch(value: string, table: [RegExp, string][]) {
  return table.find(([pattern]) => pattern.test(value))?.[1] ?? null
}

/** Navegador e sistema a partir do User-Agent (o que der para saber). */
export function describeUserAgent(
  userAgent: string | null | undefined,
): UserAgentParts {
  if (!userAgent) return { browser: null, os: null }
  return {
    browser: firstMatch(userAgent, BROWSERS),
    os: firstMatch(userAgent, SYSTEMS),
  }
}

type DeviceNameOptions = {
  /** Texto com os dois, ex.: "Chrome no macOS" (traduzido). */
  format: (parts: { browser: string; os: string }) => string
  /** Quando não dá para saber nada (ex.: "Navegador"). */
  fallback: string
}

/**
 * Nome amigável do aparelho para a sessão ("Chrome no macOS"), sem espaços
 * nas pontas e com no máximo 40 caracteres (regra da API).
 */
export function deviceNameFrom(
  userAgent: string | null | undefined,
  { format, fallback }: DeviceNameOptions,
): string {
  const { browser, os } = describeUserAgent(userAgent)
  const name =
    browser && os ? format({ browser, os }) : (browser ?? os ?? fallback)
  return capDeviceName(name)
}

/**
 * Sem espaços nas pontas e com até 40 unidades UTF-16 (`.length`, como o
 * Zod da API conta), sem partir um par substituto (emoji).
 */
export function capDeviceName(name: string): string {
  let result = ''
  for (const char of name.trim()) {
    if (result.length + char.length > DEVICE_NAME_MAX_CHARS) break
    result += char
  }
  return result.trim()
}

/** Nome padrão no servidor (sem idioma do usuário): pt-BR. */
export function defaultDeviceName(userAgent: string | null | undefined) {
  return deviceNameFrom(userAgent, {
    format: ({ browser, os }) => `${browser} no ${os}`,
    fallback: 'Navegador',
  })
}
