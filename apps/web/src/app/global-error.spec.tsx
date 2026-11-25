import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { GlobalErrorContent } from './global-error'

vi.mock('./fonts', () => ({ fontVariables: '' }))

describe('GlobalError', () => {
  it('mensagem mínima e tentar de novo', () => {
    const retry = vi.fn()
    render(<GlobalErrorContent retry={retry} />)

    expect(
      screen.getByRole('heading', { name: 'Algo deu errado' }),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(retry).toHaveBeenCalledOnce()
  })
})
