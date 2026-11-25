import type { ReactNode } from 'react'

import { renderHook, waitFor } from '@testing-library/react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import { describe, expect, it, vi } from 'vitest'

import { useUrlToken } from './use-url-token'

function wrapperWith(searchParams: string, onUrlUpdate = vi.fn()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NuqsTestingAdapter
        searchParams={searchParams}
        onUrlUpdate={onUrlUpdate}
        hasMemory
      >
        {children}
      </NuqsTestingAdapter>
    )
  }
}

describe('useUrlToken', () => {
  it('lê o token e o tira da URL, mantendo o valor', async () => {
    const onUrlUpdate = vi.fn()
    const { result } = renderHook(() => useUrlToken(), {
      wrapper: wrapperWith('?token=abc123&x=1', onUrlUpdate),
    })

    expect(result.current).toBe('abc123')
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled())
    const { searchParams, options } = onUrlUpdate.mock.calls[0]![0]
    expect(searchParams.has('token')).toBe(false)
    expect(searchParams.get('x')).toBe('1')
    // sem entrada nova no histórico
    expect(options.history).toBe('replace')
    expect(result.current).toBe('abc123')
  })

  it('sem token devolve null e não mexe na URL', async () => {
    const onUrlUpdate = vi.fn()
    const { result } = renderHook(() => useUrlToken(), {
      wrapper: wrapperWith('', onUrlUpdate),
    })

    expect(result.current).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(onUrlUpdate).not.toHaveBeenCalled()
  })
})
