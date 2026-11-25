import type { ServerEnv } from './env'

type ClientIpConfig = Partial<
  Pick<ServerEnv, 'TRUSTED_IP_HEADER' | 'TRUSTED_PROXY_HOPS'>
>

/** Cabeçalhos de IP que o cliente pode forjar; nunca seguem como vieram. */
const spoofable = ['x-forwarded-for', 'x-real-ip', 'forwarded']

function trustedClientIp(
  incoming: Headers,
  { TRUSTED_IP_HEADER, TRUSTED_PROXY_HOPS }: ClientIpConfig,
): string | undefined {
  if (TRUSTED_IP_HEADER) {
    return incoming.get(TRUSTED_IP_HEADER)?.trim() || undefined
  }
  if (TRUSTED_PROXY_HOPS) {
    const chain = (incoming.get('x-forwarded-for') ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
    // cada proxy confiável acrescenta à direita quem o chamou
    return chain[chain.length - TRUSTED_PROXY_HOPS]
  }
  return undefined
}

/**
 * Cabeçalhos da chamada do navegador para a API (/api/backend/*): tira os de
 * IP enviados pelo cliente e grava X-Forwarded-For só a partir de uma fonte
 * confiável configurada (ver env.ts). Não altera `incoming`.
 */
export function backendRequestHeaders(
  incoming: Headers,
  config: ClientIpConfig,
): Headers {
  const ip = trustedClientIp(incoming, config)
  const headers = new Headers(incoming)
  for (const name of spoofable) headers.delete(name)
  if (config.TRUSTED_IP_HEADER) headers.delete(config.TRUSTED_IP_HEADER)
  if (ip) headers.set('x-forwarded-for', ip)
  return headers
}
