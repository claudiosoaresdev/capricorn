import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ensureAccessToken, refreshAccessToken } from '@/lib/api/client'
import { readSse, SseHttpError } from '@/lib/sse'

import {
  cancelRun,
  listChatMessages,
  sendChatMessage,
  streamRunEvents,
} from './chat.service'

vi.mock('@/lib/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    defaults: { baseURL: 'https://api.test' },
  },
  ensureAccessToken: vi.fn(),
  refreshAccessToken: vi.fn(),
}))
vi.mock('@/lib/sse', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sse')>()),
  readSse: vi.fn(),
}))

const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const ensure = vi.mocked(ensureAccessToken)
const refresh = vi.mocked(refreshAccessToken)
const read = vi.mocked(readSse)

const chat = { companyId: 'c 1', projectId: 'p1', agentId: 'a1' }
const base = '/companies/c%201/projects/p1/agents/a1'

describe('chat.service', () => {
  beforeEach(() => {
    for (const fn of [get, post, ensure, refresh, read]) fn.mockReset()
  })

  it('lista as últimas 50 mensagens e o estado do computador', async () => {
    const history = { messages: [], runner: { online: true, stoppedAgents: 0 } }
    get.mockResolvedValueOnce({ data: history })

    await expect(listChatMessages(chat)).resolves.toEqual(history)
    expect(get).toHaveBeenCalledWith(`${base}/messages`, {
      params: { limit: 50 },
    })
  })

  it('envia a mensagem e devolve a execução', async () => {
    const sent = { messageId: 'm1', runId: 'r1', runner: 'online' }
    post.mockResolvedValueOnce({ data: sent })

    await expect(sendChatMessage({ ...chat, text: 'oi' })).resolves.toEqual(
      sent,
    )
    expect(post).toHaveBeenCalledWith(`${base}/messages`, { text: 'oi' })
  })

  it('para a execução', async () => {
    post.mockResolvedValueOnce({ status: 202 })

    await cancelRun({ ...chat, runId: 'r 1' })

    expect(post).toHaveBeenCalledWith(`${base}/runs/r%201/cancel`)
  })

  it('stream: abre o SSE com o Bearer e o after', async () => {
    ensure.mockResolvedValueOnce('tok')
    read.mockResolvedValueOnce()
    const signal = new AbortController().signal
    const onEvent = vi.fn()

    await streamRunEvents({ ...chat, runId: 'r1', after: 3, signal }, onEvent)

    expect(read).toHaveBeenCalledWith(
      `https://api.test${base}/runs/r1/events?after=3`,
      { headers: { Authorization: 'Bearer tok' }, signal },
      onEvent,
    )
  })

  it('stream: sem baseURL usa o caminho relativo', async () => {
    const defaults = api.defaults as { baseURL?: string }
    defaults.baseURL = undefined
    ensure.mockResolvedValueOnce('tok')
    read.mockResolvedValueOnce()
    const signal = new AbortController().signal

    await streamRunEvents({ ...chat, runId: 'r1', after: 0, signal }, vi.fn())

    expect(read.mock.calls[0]?.[0]).toBe(`${base}/runs/r1/events?after=0`)
    defaults.baseURL = 'https://api.test'
  })

  it('stream: sem access em memória vai sem Bearer; 401 renova e repete uma vez', async () => {
    ensure.mockResolvedValueOnce(null)
    read.mockRejectedValueOnce(new SseHttpError(401)).mockResolvedValueOnce()
    refresh.mockResolvedValueOnce('novo')
    const signal = new AbortController().signal

    await streamRunEvents({ ...chat, runId: 'r1', after: -1, signal }, vi.fn())

    expect(read.mock.calls[0]?.[1]).toEqual({ headers: {}, signal })
    expect(read.mock.calls[1]?.[1]).toEqual({
      headers: { Authorization: 'Bearer novo' },
      signal,
    })
  })

  it('stream: 401 sem sessão para renovar sobe o erro', async () => {
    ensure.mockResolvedValueOnce('velho')
    const unauthorized = new SseHttpError(401)
    read.mockRejectedValueOnce(unauthorized)
    refresh.mockResolvedValueOnce(null)
    const signal = new AbortController().signal

    await expect(
      streamRunEvents({ ...chat, runId: 'r1', after: -1, signal }, vi.fn()),
    ).rejects.toBe(unauthorized)
  })

  it('stream: outras falhas sobem sem renovar', async () => {
    ensure.mockResolvedValueOnce('tok')
    read.mockRejectedValueOnce(new SseHttpError(404))
    const signal = new AbortController().signal

    await expect(
      streamRunEvents({ ...chat, runId: 'r1', after: -1, signal }, vi.fn()),
    ).rejects.toBeInstanceOf(SseHttpError)
    expect(refresh).not.toHaveBeenCalled()
  })
})
