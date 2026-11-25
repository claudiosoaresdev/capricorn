import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/testing/providers'

import LocaleError from './error'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

describe('LocaleError', () => {
  it('mensagem traduzida, tentar de novo e voltar ao início', () => {
    const retry = vi.fn()
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    renderWithProviders(
      <LocaleError error={new Error('API indisponível')} retry={retry} />,
    )

    expect(
      screen.getByRole('heading', { name: 'Algo deu errado' }),
    ).toBeDefined()
    expect(
      screen.getByText(/Não deu para falar com o servidor agora/),
    ).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(
      screen
        .getByRole('link', { name: 'Voltar ao início' })
        .getAttribute('href'),
    ).toBe('/')
    consoleError.mockRestore()
  })
})
