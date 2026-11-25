import type { FastifyRequest } from 'fastify'

const SENSITIVE_QUERY_PARAMS = new Set(['token', 'code'])
const REDACTED = encodeURIComponent('[redacted]')

/** Troca o valor dos parâmetros sensíveis da query (`token`, `code`) para a URL poder ir ao log. */
export function redactUrl(url: string): string {
  const queryStart = url.indexOf('?')
  if (queryStart === -1) return url
  const query = url
    .slice(queryStart + 1)
    .split('&')
    .map((pair) => {
      const separator = pair.indexOf('=')
      if (separator === -1) return pair
      let name = pair.slice(0, separator)
      try {
        name = decodeURIComponent(name)
      } catch {
        // nome malformado: compara cru
      }
      return SENSITIVE_QUERY_PARAMS.has(name.toLowerCase())
        ? `${pair.slice(0, separator)}=${REDACTED}`
        : pair
    })
    .join('&')
  return `${url.slice(0, queryStart)}?${query}`
}

/** Mesmo formato do serializer padrão do Fastify, com a URL redigida. */
export function requestLogSerializer(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    host: request.headers.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  }
}
