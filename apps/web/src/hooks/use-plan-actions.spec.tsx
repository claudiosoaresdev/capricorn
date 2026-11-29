import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cancelPlan,
  resumeTask,
  retryTask,
  startPlan,
} from '@/services/plans.service'
import { planView } from '@/testing/plan-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  useCancelPlan,
  useResumeTask,
  useRetryTask,
  useStartPlan,
} from './use-plan-actions'
import { plansQueryKey } from './use-plans'

vi.mock('@/services/plans.service', () => ({
  startPlan: vi.fn(),
  cancelPlan: vi.fn(),
  resumeTask: vi.fn(),
  retryTask: vi.fn(),
}))

const key = plansQueryKey('c1', 'p1')

function setup<T>(hook: () => T) {
  const { wrapper, queryClient } = createHookWrapper()
  queryClient.setQueryData(key, [
    planView({ id: 'pl2', title: 'Outro' }),
    planView(),
  ])
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const { result } = renderHook(hook, { wrapper })
  return { result, invalidate, queryClient }
}

describe('use-plan-actions', () => {
  beforeEach(() => vi.clearAllMocks())

  it('useStartPlan: troca o plano na lista e pede a lista de novo', async () => {
    vi.mocked(startPlan).mockResolvedValue(planView({ status: 'running' }))
    const { result, invalidate, queryClient } = setup(() =>
      useStartPlan('c1', 'p1'),
    )
    await act(() => result.current.mutateAsync('pl1'))
    expect(startPlan).toHaveBeenCalledWith('c1', 'p1', 'pl1')
    expect(
      queryClient
        .getQueryData<ReturnType<typeof planView>[]>(key)
        ?.map((p) => p.status),
    ).toEqual(['awaiting_start', 'running'])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
  })

  it('useCancelPlan: cancela', async () => {
    vi.mocked(cancelPlan).mockResolvedValue(planView({ status: 'cancelled' }))
    const { result } = setup(() => useCancelPlan('c1', 'p1'))
    await act(() => result.current.mutateAsync('pl1'))
    expect(cancelPlan).toHaveBeenCalledWith('c1', 'p1', 'pl1')
  })

  it('useResumeTask e useRetryTask mandam o plano e a tarefa', async () => {
    vi.mocked(resumeTask).mockResolvedValue(planView())
    vi.mocked(retryTask).mockResolvedValue(planView())
    const resume = setup(() => useResumeTask('c1', 'p1'))
    await act(() =>
      resume.result.current.mutateAsync({ planId: 'pl1', taskId: 't2' }),
    )
    expect(resumeTask).toHaveBeenCalledWith('c1', 'p1', {
      planId: 'pl1',
      taskId: 't2',
    })
    const retry = setup(() => useRetryTask('c1', 'p1'))
    await act(() =>
      retry.result.current.mutateAsync({ planId: 'pl1', taskId: 't2' }),
    )
    expect(retryTask).toHaveBeenCalledWith('c1', 'p1', {
      planId: 'pl1',
      taskId: 't2',
    })
  })

  it('sem lista em cache, só pede de novo', async () => {
    vi.mocked(startPlan).mockResolvedValue(planView())
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useStartPlan('c1', 'p1'), { wrapper })
    await act(() => result.current.mutateAsync('pl1'))
    expect(queryClient.getQueryData(key)).toBeUndefined()
  })
})
