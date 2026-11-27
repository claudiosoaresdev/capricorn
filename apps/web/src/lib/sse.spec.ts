import { afterEach, describe, expect, it, vi } from 'vitest'

import { readSse, type SseEvent, SseHttpError } from './sse'

/** Resposta do `fetch` com o corpo entregue nos pedaços dados. */
function streamResponse(chunks: string[], status = 200) {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return { ok: status >= 200 && status < 300, status, body } as Response
}

const fetchMock = vi.fn<typeof fetch>()

function read(url = 'https://api.test/events') {
  const events: SseEvent[] = []
  const signal = new AbortController().signal
  const done = readSse(
    url,
    { headers: { Authorization: 'Bearer t' }, signal },
    (e) => events.push(e),
  )
  return { events, done, signal }
}

describe('readSse', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('readSse parses events split across chunks', async () => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(
      streamResponse([
        'event: run.del',
        'ta\nid: 1\ndata: {"text":"Ol',
        'á"}\n',
        '\n: ping\n\nevent: run.finished\r\nid: 2\r',
        '\ndata: {"status":"completed"}\r\n\r\n',
      ]),
    )
    const { events, done, signal } = read()

    await done

    expect(events).toEqual([
      { type: 'run.delta', id: '1', data: '{"text":"Olá"}' },
      { type: 'run.finished', id: '2', data: '{"status":"completed"}' },
    ])
    expect(fetchMock).toHaveBeenCalledWith('https://api.test/events', {
      headers: { Authorization: 'Bearer t', Accept: 'text/event-stream' },
      signal,
      cache: 'no-store',
    })
  })

  it('junta várias linhas de data, usa "message" sem event e ignora o resto', async () => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(
      streamResponse([
        'data:a\ndata: b\nretry: 10\nsem-dois-pontos\n\n',
        'event: vazio\n\n',
        'id: 9\ndata: sem fim',
      ]),
    )
    const { events, done } = read()

    await done

    // o bloco sem data não é evento; o último, sem a linha em branco, se perde
    expect(events).toEqual([{ type: 'message', data: 'a\nb' }])
  })

  it('resposta que não é 2xx vira SseHttpError com o status', async () => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(streamResponse([], 401))

    const error = await read().done.catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SseHttpError)
    expect((error as SseHttpError).status).toBe(401)
  })

  it('resposta sem corpo falha', async () => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: null,
    } as Response)

    await expect(read().done).rejects.toThrow('sem corpo')
  })
})
