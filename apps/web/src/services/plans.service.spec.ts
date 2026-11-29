import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { planView } from '@/testing/plan-fixtures'

import {
  cancelPlan,
  listPlans,
  resumeTask,
  retryTask,
  startPlan,
} from './plans.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const base = '/companies/c%201/projects/p1/plans'

describe('plans.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('lista os planos do projeto', async () => {
    get.mockResolvedValueOnce({ data: [planView()] })
    await expect(listPlans('c 1', 'p1')).resolves.toEqual([planView()])
    expect(get).toHaveBeenCalledWith(base)
  })

  it('inicia e cancela o plano', async () => {
    post.mockResolvedValue({ data: planView({ status: 'running' }) })
    await expect(startPlan('c 1', 'p1', 'pl 1')).resolves.toMatchObject({
      status: 'running',
    })
    expect(post).toHaveBeenCalledWith(`${base}/pl%201/start`)
    await cancelPlan('c 1', 'p1', 'pl1')
    expect(post).toHaveBeenCalledWith(`${base}/pl1/cancel`)
  })

  it('retoma e tenta de novo uma tarefa', async () => {
    post.mockResolvedValue({ data: planView() })
    await resumeTask('c 1', 'p1', { planId: 'pl1', taskId: 't 2' })
    expect(post).toHaveBeenCalledWith(`${base}/pl1/tasks/t%202/resume`)
    await expect(
      retryTask('c 1', 'p1', { planId: 'pl1', taskId: 't2' }),
    ).resolves.toEqual(planView())
    expect(post).toHaveBeenCalledWith(`${base}/pl1/tasks/t2/retry`)
  })
})
