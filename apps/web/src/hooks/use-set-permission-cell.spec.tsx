import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { setPermissionCell } from '@/services/project-permissions.service'
import { defaultMatrix, permissionsView } from '@/testing/permission-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { projectPermissionsQueryKey } from './use-project-permissions'
import {
  setPermissionCellMutationKey,
  useSetPermissionCell,
} from './use-set-permission-cell'

vi.mock('@/services/project-permissions.service', () => ({
  setPermissionCell: vi.fn(),
}))
const setCell = vi.mocked(setPermissionCell)

describe('useSetPermissionCell', () => {
  it('grava a célula, põe a tela devolvida no cache e recarrega', async () => {
    const matrix = defaultMatrix()
    matrix.RECRUIT.EDIT = 'allow'
    const saved = permissionsView({ matrix })
    setCell.mockResolvedValueOnce(saved)
    const { wrapper, queryClient } = createHookWrapper()
    const key = projectPermissionsQueryKey('c1', 'p1')
    queryClient.setQueryData(key, permissionsView())
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const onError = vi.fn()
    const { result } = renderHook(
      () =>
        useSetPermissionCell(
          'c1',
          'p1',
          { rank: 'RECRUIT', action: 'EDIT' },
          onError,
        ),
      { wrapper },
    )

    const input = { rank: 'RECRUIT', action: 'EDIT', level: 'allow' } as const
    await act(() => result.current.mutateAsync(input))

    expect(setCell).toHaveBeenCalledWith('c1', 'p1', input)
    expect(queryClient.getQueryData(key)).toEqual(saved)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
    expect(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: setPermissionCellMutationKey('c1', 'p1') }),
    ).toHaveLength(1)
    expect(onError).not.toHaveBeenCalled()
  })

  it('cada célula tem seu escopo; a falha chama onError', async () => {
    const error = new Error('falhou')
    setCell.mockRejectedValueOnce(error)
    const { wrapper, queryClient } = createHookWrapper()
    const onError = vi.fn()
    const { result } = renderHook(
      () =>
        useSetPermissionCell(
          'c1',
          'p1',
          { rank: 'ELITE', action: 'PUSH' },
          onError,
        ),
      { wrapper },
    )

    await act(async () => {
      await result.current
        .mutateAsync({ rank: 'ELITE', action: 'PUSH', level: 'deny' })
        .catch(() => {})
    })

    expect(onError.mock.calls[0]?.[0]).toBe(error)
    const [mutation] = queryClient.getMutationCache().getAll()
    expect(mutation?.options.scope).toEqual({
      id: 'set-permission-cell:c1:p1:ELITE:PUSH',
    })
  })
})
