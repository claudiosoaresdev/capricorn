import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { spendingView } from '@/testing/spending-fixtures'

import { getSpending, setSpendingLimit } from './spending.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), put: vi.fn() },
}))
const get = vi.mocked(api.get)
const put = vi.mocked(api.put)

describe('spending.service', () => {
  beforeEach(() => {
    get.mockReset()
    put.mockReset()
  })

  it('busca os gastos e limites do mês da empresa', async () => {
    get.mockResolvedValueOnce({ data: spendingView() })
    await expect(getSpending('c 1')).resolves.toEqual(spendingView())
    expect(get).toHaveBeenCalledWith('/companies/c%201/spending')
  })

  it('muda o limite da empresa', async () => {
    put.mockResolvedValueOnce({ data: spendingView() })
    await expect(
      setSpendingLimit('c1', { squadId: null, amountUsd: 2000 }),
    ).resolves.toEqual(spendingView())
    expect(put).toHaveBeenCalledWith('/companies/c1/spending/limit', {
      amountUsd: 2000,
    })
  })

  it('muda (ou tira) o limite de um squad', async () => {
    put.mockResolvedValueOnce({ data: spendingView() })
    await setSpendingLimit('c1', { squadId: 's 1', amountUsd: null })
    expect(put).toHaveBeenCalledWith(
      '/companies/c1/squads/s%201/spending/limit',
      { amountUsd: null },
    )
  })
})
