import type { ServerEnv } from '@capricorn/env/web'

export type ClientIpConfig = Partial<
  Pick<ServerEnv, 'TRUSTED_IP_HEADER' | 'TRUSTED_PROXY_HOPS'>
>

/**
 * IP do cliente para o X-Forwarded-For enviado à API, só de fonte confiável
 * (ver env.ts). Os cabeçalhos de IP enviados pelo navegador (x-forwarded-for,
 * x-real-ip, forwarded) nunca valem por si: sem configuração, `undefined`.
 */
export function trustedClientIp(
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
