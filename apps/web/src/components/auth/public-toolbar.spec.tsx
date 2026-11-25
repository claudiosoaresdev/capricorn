import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/testing/providers'

import { PublicToolbar } from './public-toolbar'

const nav = vi.hoisted(() => ({ pathname: '/sign-in' }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: vi.fn() }),
}))

describe('PublicToolbar', () => {
  it('some no "Entrar"', () => {
    nav.pathname = '/sign-in'
    const { container } = renderWithProviders(<PublicToolbar />)
    expect(container.innerHTML).toBe('')
  })

  it('aparece nas outras telas de entrada', () => {
    nav.pathname = '/sign-up'
    renderWithProviders(<PublicToolbar />)
    expect(screen.getByRole('button', { name: 'Mudar tema' })).toBeDefined()
  })
})
