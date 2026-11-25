import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PageTransition } from './page-transition'

let pathname = '/sign-in'
vi.mock('@/i18n/navigation', () => ({ usePathname: () => pathname }))

describe('PageTransition', () => {
  it('envolve a tela com a classe recebida e começa a entrada transparente', () => {
    render(
      <PageTransition className="flex">
        <p>conteúdo</p>
      </PageTransition>,
    )
    const wrapper = screen.getByText('conteúdo').parentElement
    expect(wrapper?.className).toBe('flex')
    expect(wrapper?.style.opacity).toBe('0')
  })

  it('remonta o bloco a cada troca de rota (a entrada roda de novo)', () => {
    pathname = '/sign-in'
    const { rerender } = render(
      <PageTransition>
        <p>tela</p>
      </PageTransition>,
    )
    const first = screen.getByText('tela').parentElement

    pathname = '/sign-up'
    rerender(
      <PageTransition>
        <p>tela</p>
      </PageTransition>,
    )
    expect(screen.getByText('tela').parentElement).not.toBe(first)
  })
})
