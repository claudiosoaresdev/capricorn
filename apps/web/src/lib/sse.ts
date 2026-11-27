/** Um evento de `text/event-stream`: `event:` (padrão `message`), `id:` e `data:`. */
export type SseEvent = { type: string; id?: string; data: string }

/** A conexão SSE respondeu fora de 2xx (ex.: 401, 404). */
export class SseHttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`SSE respondeu ${status}`)
    this.name = 'SseHttpError'
    this.status = status
  }
}

/** Interpreta um bloco (as linhas entre duas linhas em branco). */
function parseBlock(block: string): SseEvent | null {
  let type = 'message'
  let id: string | undefined
  const data: string[] = []
  for (const line of block.split('\n')) {
    const colon = line.indexOf(':')
    // comentário (`: ping`) ou linha sem campo
    if (colon <= 0) continue
    const field = line.slice(0, colon)
    const value = line.slice(colon + 1).replace(/^ /, '')
    if (field === 'event') type = value
    else if (field === 'id') id = value
    else if (field === 'data') data.push(value)
  }
  if (data.length === 0) return null
  return id === undefined
    ? { type, data: data.join('\n') }
    : { type, id, data: data.join('\n') }
}

/**
 * Lê um `text/event-stream` com `fetch` + `ReadableStream` (o `EventSource`
 * não manda `Authorization`). Chama `onEvent` a cada evento completo, ignora
 * os comentários (`: ping`) e termina quando o servidor fecha. Um evento
 * cortado no fim (sem a linha em branco) é descartado, como no EventSource.
 */
export async function readSse(
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
  onEvent: (event: SseEvent) => void,
): Promise<void> {
  const response = await fetch(url, {
    headers: { ...init.headers, Accept: 'text/event-stream' },
    signal: init.signal,
    cache: 'no-store',
  })
  if (!response.ok) throw new SseHttpError(response.status)
  if (!response.body) throw new Error('Resposta SSE sem corpo')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    // \r\n e \r viram \n; um \r no fim pode ser metade de um \r\n
    const pendingCr = buffer.endsWith('\r')
    buffer = buffer.slice(0, pendingCr ? -1 : undefined).replace(/\r\n?/g, '\n')
    let end = buffer.indexOf('\n\n')
    while (end !== -1) {
      const event = parseBlock(buffer.slice(0, end))
      buffer = buffer.slice(end + 2)
      if (event) onEvent(event)
      end = buffer.indexOf('\n\n')
    }
    if (pendingCr) buffer += '\r'
  }
}
