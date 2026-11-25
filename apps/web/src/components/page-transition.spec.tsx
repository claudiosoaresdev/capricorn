import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PageTransition } from './page-transition'

vi.mock('@/i18n/navigation', () => ({ usePathname: () => '/sign-in' }))

describe('PageTransition', () => {
  it('a primeira tela já sai visível (sem esperar a animação)', () => {
    render(
      <PageTransition className="flex">
        <p>conteúdo</p>
      </PageTransition>,
    )
    const wrapper = screen.getByText('conteúdo').parentElement
    expect(wrapper?.className).toBe('flex')
    expect(wrapper?.style.opacity).not.toBe('0')
  })
})
