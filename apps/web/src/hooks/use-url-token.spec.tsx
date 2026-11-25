import type { ReactNode } from 'react'

import { render, renderHook, screen, waitFor } from '@testing-library/react'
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

  it('adota um token que só chega depois (ex.: query lida após hidratar)', async () => {
    const onUrlUpdate = vi.fn()
    function Probe() {
      return <output>{useUrlToken() ?? 'sem token'}</output>
    }
    const tree = (searchParams: string) => (
      <NuqsTestingAdapter
        searchParams={searchParams}
        onUrlUpdate={onUrlUpdate}
        hasMemory
      >
        <Probe />
      </NuqsTestingAdapter>
    )

    const { rerender } = render(tree(''))
    expect(screen.getByRole('status').textContent).toBe('sem token')

    rerender(tree('?token=tardio'))
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('tardio'),
    )
    // ainda sai da URL, e o valor adotado fica
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled())
    expect(onUrlUpdate.mock.calls.at(-1)![0].searchParams.has('token')).toBe(
      false,
    )
    expect(screen.getByRole('status').textContent).toBe('tardio')
  })
})
