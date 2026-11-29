import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ensureAccessToken } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { chatMessagesKey } from './use-chat'
import { retryDelay, useRunStream } from './use-run-stream'

vi.mock('@/lib/api/client', () => ({
  api: { defaults: { baseURL: 'https://api.test' } },
  ensureAccessToken: vi.fn(),
  refreshAccessToken: vi.fn(),
}))
const ensure = vi.mocked(ensureAccessToken)

const chat = { companyId: 'c1', projectId: 'p1', agentId: 'a1' }
const eventsUrl = (after: number) =>
  `https://api.test/companies/c1/projects/p1/agents/a1/runs/r1/events?after=${after}`

type Sent = { type: string; seq: number; payload?: Record<string, unknown> }

const frame = ({ type, seq, payload = {} }: Sent) =>
  `event: ${type}\nid: ${seq}\ndata: ${JSON.stringify({ type, seq, runId: 'r1', ...payload })}\n\n`

/** Corpo SSE que entrega os eventos e fecha (ou fica aberto, se `open`). */
function sse(events: Sent[], { open = false, status = 200 } = {}) {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(frame(e)))
      if (!open) controller.close()
    },
  })
  return { ok: status < 300, status, body } as Response
}

const fetchMock = vi.fn<typeof fetch>()

function renderStream(runId: string | undefined = 'r1', onFinished = vi.fn()) {
  const { wrapper, queryClient } = createHookWrapper()
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const view = renderHook(
    ({ id }: { id: string | undefined }) => useRunStream(chat, id, onFinished),
    { wrapper, initialProps: { id: runId } as { id: string | undefined } },
  )
  return { ...view, invalidate, onFinished }
}

describe('useRunStream', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    ensure.mockReset()
    ensure.mockResolvedValue('tok')
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sem execução fica parado e não conecta', () => {
    const { result } = renderStream(undefined)

    expect(result.current).toEqual({ text: '', tools: [], status: 'idle' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('useRunStream accumulates deltas and reconnects with after', async () => {
    fetchMock
      .mockResolvedValueOnce(
        sse([
          { type: 'run.started', seq: 0 },
          { type: 'run.delta', seq: 1, payload: { text: 'É um ' } },
          {
            type: 'run.tool',
            seq: 2,
            payload: { name: 'Read', summary: 'Lendo README.md' },
          },
        ]),
      )
      // cai de novo sem nada: tenta mais uma vez com o mesmo after
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        sse([
          // repetido (servidor reenviou): ignorado
          { type: 'run.delta', seq: 1, payload: { text: 'É um ' } },
          { type: 'run.delta', seq: 3, payload: { text: 'monorepo' } },
          {
            type: 'run.finished',
            seq: 4,
            payload: { status: 'completed', text: 'É um monorepo.' },
          },
        ]),
      )
    const { result, invalidate, onFinished } = renderStream()

    await waitFor(() => expect(result.current.status).toBe('completed'))

    expect(result.current).toEqual({
      text: 'É um monorepo.',
      tools: [{ name: 'Read', summary: 'Lendo README.md' }],
      status: 'completed',
    })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      eventsUrl(-1),
      eventsUrl(2),
      eventsUrl(2),
    ])
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'text/event-stream',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: chatMessagesKey(chat) })
    expect(onFinished).toHaveBeenCalledWith('r1', result.current)
  })

  it('termina com falha e o erro do runner, mantendo o texto que chegou', async () => {
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'run.started', seq: 0 },
        { type: 'run.delta', seq: 1, payload: { text: 'parcial' } },
        {
          type: 'run.finished',
          seq: 2,
          payload: {
            status: 'failed',
            text: '',
            error: 'Faça login no Claude Code pelo terminal',
          },
        },
      ]),
    )
    const { result } = renderStream()

    await waitFor(() => expect(result.current.status).toBe('failed'))
    expect(result.current).toEqual({
      text: 'parcial',
      tools: [],
      status: 'failed',
      error: 'Faça login no Claude Code pelo terminal',
    })
  })

  it('ignora eventos com JSON inválido ou campos faltando', async () => {
    const bad =
      'event: run.delta\nid: 1\ndata: {quebrado\n\n' +
      'event: run.delta\nid: 2\ndata: {"text":3}\n\n' +
      'event: run.tool\nid: 3\ndata: {"name":"Read"}\n\n' +
      'event: run.finished\nid: 4\ndata: {"status":"talvez"}\n\n' +
      'event: run.outro\nid: 5\ndata: null\n\n' +
      'event: run.outro\nid: 6\ndata: {}\n\n' +
      'data: sem tipo nem id\n\n'
    const encoder = new TextEncoder()
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: new ReadableStream({
          start(c) {
            c.enqueue(encoder.encode(bad))
            c.close()
          },
        }),
      } as Response)
      .mockResolvedValueOnce(
        sse([
          {
            type: 'run.finished',
            seq: 7,
            payload: { status: 'cancelled' },
          },
        ]),
      )
    const { result } = renderStream()

    await waitFor(() => expect(result.current.status).toBe('cancelled'))
    expect(result.current.text).toBe('')
    expect(result.current.tools).toEqual([])
    expect(fetchMock.mock.calls[1]?.[0]).toBe(eventsUrl(6))
  })

  it('run.started de novo (o runner recomeçou) zera o texto, as ferramentas e o seq', async () => {
    fetchMock
      .mockResolvedValueOnce(
        sse([
          { type: 'run.started', seq: 0 },
          { type: 'run.delta', seq: 1, payload: { text: 'velho' } },
          {
            type: 'run.tool',
            seq: 2,
            payload: { name: 'Read', summary: 'Lendo a.md' },
          },
        ]),
      )
      .mockResolvedValueOnce(
        sse([
          { type: 'run.started', seq: 0 },
          { type: 'run.delta', seq: 1, payload: { text: 'novo' } },
          {
            type: 'run.finished',
            seq: 2,
            payload: { status: 'completed', text: '' },
          },
        ]),
      )
    const { result } = renderStream()

    await waitFor(() => expect(result.current.status).toBe('completed'))

    expect(result.current).toEqual({
      text: 'novo',
      tools: [],
      status: 'completed',
    })
  })

  it('conexão que fecha sem eventos reconecta com espera crescente', async () => {
    const at: number[] = []
    fetchMock.mockImplementation(() => {
      at.push(Date.now())
      return Promise.resolve(sse([]))
    })
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener')
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener')
    const { unmount } = renderStream()

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3), {
      timeout: 2000,
    })
    unmount()

    // 250 ms e depois 500 ms (antes: 250 ms para sempre)
    expect(at[2]! - at[1]!).toBeGreaterThanOrEqual(450)
    // a espera não deixa ouvinte de abort para trás
    const sleeps = add.mock.calls.filter(
      ([type, , options]) =>
        type === 'abort' &&
        typeof options === 'object' &&
        options.once === true,
    )
    expect(sleeps.length).toBeGreaterThanOrEqual(2)
    for (const [, listener] of sleeps.slice(0, 2)) {
      expect(remove).toHaveBeenCalledWith('abort', listener)
    }
    add.mockRestore()
    remove.mockRestore()
  })

  it('execução inexistente (404) termina em falha sem tentar de novo', async () => {
    fetchMock.mockResolvedValueOnce(sse([], { status: 404 }))
    const { result } = renderStream()

    await waitFor(() => expect(result.current.status).toBe('failed'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ao desmontar aborta a conexão e não reconecta', async () => {
    // como o fetch de verdade: rejeita quando o sinal aborta
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    const { unmount } = renderStream()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const signal = fetchMock.mock.calls[0]?.[1]?.signal

    unmount()
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(signal?.aborted).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('desmontar no meio da espera para reconectar não conecta mais', async () => {
    // relógio falso só para a espera entre reconexões: nada depende da carga da máquina
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      const { unmount } = renderStream()
      // a primeira conexão falhou e a espera para reconectar está marcada
      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(vi.getTimerCount()).toBe(1)
      })

      unmount()
      // desmontar cancela a espera e passar todo o tempo dela não reconecta
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(retryDelay(10))

      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('trocar de execução zera o estado', async () => {
    fetchMock.mockResolvedValueOnce(
      sse(
        [
          { type: 'run.started', seq: 0 },
          { type: 'run.delta', seq: 1, payload: { text: 'a' } },
        ],
        { open: true },
      ),
    )
    const { result, rerender } = renderStream()
    await waitFor(() => expect(result.current.text).toBe('a'))

    rerender({ id: undefined })

    expect(result.current).toEqual({ text: '', tools: [], status: 'idle' })
  })
})
