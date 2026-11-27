import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getMyRunner } from '@/services/runner.service'
import { getCurrentUser } from '@/services/session.service'
import { sessionAs } from '@/testing/hire-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  MY_RUNNER_REFETCH_MS,
  myRunnerQueryKey,
  useMyRunner,
} from './use-my-runner'

vi.mock('@/services/runner.service', () => ({ getMyRunner: vi.fn() }))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
const get = vi.mocked(getMyRunner)
const session = vi.mocked(getCurrentUser)
const runner = { id: 'r1', name: 'MacBook da Ana', online: true as const }

describe('useMyRunner', () => {
  beforeEach(() => {
    get.mockReset()
    session.mockReset()
  })

  it.each(['owner', 'admin'] as const)(
    '%s: busca o runner ligado a cada 5 s',
    async (role) => {
      session.mockResolvedValue(sessionAs(role))
      get.mockResolvedValue(runner)
      const { wrapper, queryClient } = createHookWrapper()
      const { result } = renderHook(() => useMyRunner('c1'), { wrapper })

      await waitFor(() => expect(result.current.data).toEqual(runner))
      expect(get).toHaveBeenCalledWith('c1')
      expect(myRunnerQueryKey('c1')).toEqual(['companies', 'c1', 'runner'])
      const query = queryClient
        .getQueryCache()
        .find({ queryKey: myRunnerQueryKey('c1') })
      expect(
        (query?.options as { refetchInterval?: number }).refetchInterval,
      ).toBe(MY_RUNNER_REFETCH_MS)
      expect(MY_RUNNER_REFETCH_MS).toBe(5_000)
    },
  )

  it('Membro nunca pergunta (a API daria 403)', async () => {
    session.mockResolvedValue(sessionAs('member'))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useMyRunner('c1'), { wrapper })

    await waitFor(() => expect(session).toHaveBeenCalled())
    expect(result.current.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
  })

  it('empresa que não é da pessoa ou sem empresa: não pergunta', async () => {
    session.mockResolvedValue(sessionAs('owner'))
    const { wrapper } = createHookWrapper()
    const other = renderHook(() => useMyRunner('alheia'), { wrapper })
    const none = renderHook(() => useMyRunner(undefined), { wrapper })

    await waitFor(() => expect(session).toHaveBeenCalled())
    expect(other.result.current.fetchStatus).toBe('idle')
    expect(none.result.current.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
  })
})
