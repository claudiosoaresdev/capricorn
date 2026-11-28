import { act, renderHook, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RUNNER_REQUEST_POLL_MS } from '@capricorn/agents'

import type { RunnerRequestView } from '@/lib/api/types'
import {
  createRunnerRequest,
  getRunnerRequest,
} from '@/services/runner.service'
import { createHookWrapper } from '@/testing/providers'

import {
  RunnerRequestError,
  runnerRequestQueryKey,
  usePickFolder,
  useRunnerJob,
  useRunnerRequest,
  waitForRunnerRequest,
} from './use-runner-request'

vi.mock('@/services/runner.service', () => ({
  createRunnerRequest: vi.fn(),
  getRunnerRequest: vi.fn(),
}))
const create = vi.mocked(createRunnerRequest)
const get = vi.mocked(getRunnerRequest)

const view = (over: Partial<RunnerRequestView> = {}): RunnerRequestView => ({
  id: 'rq1',
  kind: 'pick',
  status: 'pending',
  result: null,
  error: null,
  ...over,
})

const conflict = (code: string) =>
  new AxiosError('409', 'ERR', undefined, undefined, {
    status: 409,
    statusText: 'Conflict',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code, message: 'x' },
  })

describe('useRunnerRequest', () => {
  beforeEach(() => {
    create.mockReset()
    get.mockReset()
  })

  it('consulta a cada RUNNER_REQUEST_POLL_MS enquanto pending', async () => {
    get
      .mockResolvedValueOnce(view())
      .mockResolvedValueOnce(view({ status: 'done', result: { path: null } }))
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useRunnerRequest('c1', 'rq1'), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data?.status).toBe('pending'))
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: runnerRequestQueryKey('c1', 'rq1') })
    const interval = (
      query?.options as { refetchInterval: (q: unknown) => unknown }
    ).refetchInterval
    expect(interval(query)).toBe(RUNNER_REQUEST_POLL_MS)

    await waitFor(() => expect(result.current.data?.status).toBe('done'))
    expect(interval(query)).toBe(false)
    expect(get).toHaveBeenCalledWith('c1', 'rq1')
    expect(runnerRequestQueryKey('c1', 'rq1')).toEqual([
      'companies',
      'c1',
      'runner-requests',
      'rq1',
    ])
  })

  it('sem id não consulta', () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => useRunnerRequest('c1', null), { wrapper })
    expect(get).not.toHaveBeenCalled()
  })
})

describe('useRunnerJob', () => {
  beforeEach(() => {
    create.mockReset()
    get.mockReset()
  })

  function renderJob() {
    const { wrapper } = createHookWrapper()
    return renderHook(() => useRunnerJob('c1'), { wrapper })
  }

  it('começa parado; ao pedir fica starting, depois pending e done', async () => {
    let resolveCreate: (id: string) => void = () => {}
    create.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve
      }),
    )
    get.mockResolvedValueOnce(view({ status: 'done', result: { path: '/a' } }))
    const { result } = renderJob()
    expect(result.current.state).toEqual({ status: 'idle' })

    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'starting' }),
    )
    expect(create).toHaveBeenCalledWith('c1', { kind: 'pick' })

    act(() => resolveCreate('rq1'))
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'done',
        result: { path: '/a' },
      }),
    )

    act(() => result.current.reset())
    expect(result.current.state).toEqual({ status: 'idle' })
  })

  it('pending enquanto o runner não responde', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockReturnValue(new Promise(() => {}))
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'pending' }),
    )
  })

  it('failed com o código do runner', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(
      view({
        status: 'failed',
        error: { code: 'folder_not_found', message: 'x' },
      }),
    )
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'inspect', path: '/x' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'failed',
        code: 'folder_not_found',
      }),
    )
  })

  it('failed sem erro vira unknown', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(view({ status: 'failed' }))
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'failed',
        code: 'unknown',
      }),
    )
  })

  it('a consulta falhando também é failed', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockRejectedValueOnce(new Error('rede'))
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'failed',
        code: 'unknown',
      }),
    )
  })

  it('expired quando o runner caiu no meio', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(view({ status: 'expired' }))
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'expired' }),
    )
  })

  it('erro ao criar o pedido (409 runner_offline)', async () => {
    create.mockRejectedValueOnce(conflict('runner_offline'))
    const { result } = renderJob()
    act(() => result.current.start({ kind: 'pick' }))
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'error',
        code: 'runner_offline',
      }),
    )
  })
})

describe('waitForRunnerRequest', () => {
  beforeEach(() => get.mockReset())

  it('consulta de novo depois de RUNNER_REQUEST_POLL_MS até sair de pending', async () => {
    vi.useFakeTimers()
    try {
      get
        .mockResolvedValueOnce(view())
        .mockResolvedValueOnce(view({ status: 'done' }))
      const waiting = waitForRunnerRequest('c1', 'rq1')
      await vi.advanceTimersByTimeAsync(RUNNER_REQUEST_POLL_MS - 1)
      expect(get).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      await expect(waiting).resolves.toEqual(view({ status: 'done' }))
      expect(get).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('usePickFolder', () => {
  beforeEach(() => {
    create.mockReset()
    get.mockReset()
  })

  async function pick() {
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => usePickFolder('c1'), { wrapper })
    let outcome: unknown
    await act(async () => {
      outcome = await result.current
        .mutateAsync()
        .catch((error: unknown) => error)
    })
    return outcome
  }

  it('devolve o caminho escolhido', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(
      view({ status: 'done', result: { path: '~/code/web' } }),
    )
    await expect(pick()).resolves.toBe('~/code/web')
    expect(create).toHaveBeenCalledWith('c1', { kind: 'pick' })
  })

  it('seletor fechado: null', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(view({ status: 'done', result: { path: null } }))
    await expect(pick()).resolves.toBeNull()
  })

  it('expired vira RunnerRequestError("expired")', async () => {
    create.mockResolvedValueOnce('rq1')
    get.mockResolvedValueOnce(view({ status: 'expired' }))
    const error = await pick()
    expect(error).toBeInstanceOf(RunnerRequestError)
    expect((error as RunnerRequestError).code).toBe('expired')
    expect((error as Error).name).toBe('RunnerRequestError')
  })

  it('failed leva o código do runner, ou unknown', async () => {
    create.mockResolvedValueOnce('rq1').mockResolvedValueOnce('rq2')
    get
      .mockResolvedValueOnce(
        view({ status: 'failed', error: { code: 'pick_busy', message: 'x' } }),
      )
      .mockResolvedValueOnce(view({ status: 'failed' }))
    expect(((await pick()) as RunnerRequestError).code).toBe('pick_busy')
    expect(((await pick()) as RunnerRequestError).code).toBe('unknown')
  })
})
