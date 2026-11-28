import type { RunnerReplyPayload } from '../ports/outbound/cloud-link.port.js'

export const replyOk = (
  requestId: string,
  data: unknown,
): RunnerReplyPayload => ({
  type: 'runner.reply',
  requestId,
  ok: true,
  data,
})

/** Erro conhecido (com `code` próprio) vai como está; o resto vira `fallbackCode`. */
export const replyError = (
  requestId: string,
  error: unknown,
  known: readonly (new (...args: never[]) => Error & { code: string })[],
  fallbackCode: string,
  fallbackMessage: string,
): RunnerReplyPayload => {
  const match = known.some((type) => error instanceof type)
    ? (error as Error & { code: string })
    : undefined
  return {
    type: 'runner.reply',
    requestId,
    ok: false,
    code: match?.code ?? fallbackCode,
    message: match?.message ?? fallbackMessage,
  }
}
