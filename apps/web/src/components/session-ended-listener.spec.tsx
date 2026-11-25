import { QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionQueryKey } from '@/hooks/use-session'
import { setSessionEndedHandler } from '@/lib/api/session-ended'
import { useAuthStore } from '@/stores/auth-store'
import { testQueryClient } from '@/testing/providers'

import { SessionEndedListener } from './session-ended-listener'

const replace = vi.fn()
let pathname = '/settings'
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
}))
vi.mock('@/lib/api/session-ended', () => ({ setSessionEndedHandler: vi.fn() }))
const register = vi.mocked(setSessionEndedHandler)

function mount() {
  const queryClient = testQueryClient()
  queryClient.setQueryData(sessionQueryKey, { user: { name: 'Ana' } })
  queryClient.setQueryData(['sessions'], [])
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SessionEndedListener />
    </QueryClientProvider>,
  )
  const handler = register.mock.calls.at(-1)![0]!
  return { queryClient, handler, view }
}

describe('SessionEndedListener', () => {
  beforeEach(() => {
    replace.mockReset()
    register.mockReset()
    pathname = '/settings'
  })

  it('sessão encerrada: esquece os dados e vai ao login com next e motivo', () => {
    useAuthStore.getState().setAccessToken('at-1', 900)
    const { queryClient, handler } = mount()

    act(() => handler('refresh_reuse'))

    expect(queryClient.getQueryData(sessionQueryKey)).toBeNull()
    expect(queryClient.getQueryData(['sessions'])).toBeUndefined()
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(replace).toHaveBeenCalledWith({
      pathname: '/sign-in',
      query: { next: '/settings', reason: 'refresh_reuse' },
    })
  })

  it('next leva também a query da página', () => {
    window.history.replaceState(null, '', '/settings?aba=2')
    const { handler } = mount()
    act(() => handler('session_expired'))
    expect(replace).toHaveBeenCalledWith({
      pathname: '/sign-in',
      query: { next: '/settings?aba=2', reason: 'session_expired' },
    })
    window.history.replaceState(null, '', '/')
  })

  it('já numa tela de entrada: não navega', () => {
    pathname = '/sign-in/two-factor'
    const { handler } = mount()
    act(() => handler('session_expired'))
    expect(replace).not.toHaveBeenCalled()
  })

  it('desmontar tira o handler', () => {
    const { view } = mount()
    view.unmount()
    expect(register).toHaveBeenLastCalledWith(null)
  })
})
