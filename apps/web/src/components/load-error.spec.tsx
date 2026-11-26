import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LoadError } from './load-error'

describe('LoadError', () => {
  it('mostra o aviso de erro e o botão de tentar de novo abaixo dele', () => {
    const onRetry = vi.fn()
    render(
      <LoadError
        message="Não deu para carregar."
        retryLabel="Tentar de novo"
        onRetry={onRetry}
      />,
    )

    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Não deu para carregar.')
    const retry = screen.getByRole('button', { name: 'Tentar de novo' })
    // o botão fica fora do aviso
    expect(alert.contains(retry)).toBe(false)

    fireEvent.click(retry)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
