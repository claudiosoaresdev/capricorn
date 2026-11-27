import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { ChatHistory } from '@/lib/api/types'
import { createHookWrapper } from '@/testing/providers'

import { chatMessagesKey, useChat } from './use-chat'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const chat = { companyId: 'c1', projectId: 'p1', agentId: 'a1' }
const base = '/companies/c1/projects/p1/agents/a1'
const history: ChatHistory = {
  messages: [],
  runner: { online: true, stoppedAgents: 0 },
}

describe('useChat', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('busca as mensagens do chat', async () => {
    get.mockResolvedValue({ data: history })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useChat('c1', 'p1', 'a1'), {
      wrapper,
    })

    await waitFor(() => expect(result.current.messages.data).toEqual(history))
    expect(get).toHaveBeenCalledWith(`${base}/messages`, {
      params: { limit: 50 },
    })
  })

  it('confere o estado do computador de novo a cada 30 s (com a aba visível)', async () => {
    get.mockResolvedValue({ data: history })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useChat('c1', 'p1', 'a1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.messages.data).toBeDefined())

    const options = queryClient
      .getQueryCache()
      .find({ queryKey: chatMessagesKey(chat) })?.observers[0]?.options
    expect(options?.refetchInterval).toBe(30_000)
    expect(options?.refetchIntervalInBackground).not.toBe(true)
  })

  it('sem empresa ainda não busca nada', () => {
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useChat(undefined, 'p1', 'a1'), {
      wrapper,
    })

    expect(result.current.messages.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
  })

  it('sem empresa enviar e parar falham sem chamar a API', async () => {
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useChat(undefined, 'p1', 'a1'), {
      wrapper,
    })

    await expect(result.current.send.mutateAsync('oi')).rejects.toThrow()
    await expect(result.current.cancel.mutateAsync('r1')).rejects.toThrow()
    expect(post).not.toHaveBeenCalled()
  })

  it('enviar: põe a mensagem na lista na hora e recarrega', async () => {
    get.mockResolvedValue({ data: history })
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'offline' },
    })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useChat('c1', 'p1', 'a1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.messages.data).toBeDefined())
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    get.mockReturnValue(new Promise(() => {}))

    await act(() => result.current.send.mutateAsync('Olá'))

    expect(post).toHaveBeenCalledWith(`${base}/messages`, { text: 'Olá' })
    expect(
      queryClient.getQueryData<ChatHistory>(chatMessagesKey(chat))?.messages,
    ).toEqual([
      expect.objectContaining({
        id: 'm1',
        role: 'person',
        text: 'Olá',
        status: 'queued',
        runId: 'r1',
      }),
    ])
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: chatMessagesKey(chat),
    })
  })

  it('enviar antes da lista chegar só recarrega', async () => {
    get.mockReturnValue(new Promise(() => {}))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useChat('c1', 'p1', 'a1'), {
      wrapper,
    })

    await act(() => result.current.send.mutateAsync('Olá'))

    expect(queryClient.getQueryData(chatMessagesKey(chat))).toBeUndefined()
  })

  it('parar: POST no cancel da execução', async () => {
    get.mockResolvedValue({ data: history })
    post.mockResolvedValueOnce({ status: 202 })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useChat('c1', 'p1', 'a1'), {
      wrapper,
    })

    await act(() => result.current.cancel.mutateAsync('r1'))

    expect(post).toHaveBeenCalledWith(`${base}/runs/r1/cancel`)
  })
})
