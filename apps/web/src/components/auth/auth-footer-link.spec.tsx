import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AuthFooterLink } from './auth-footer-link'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

describe('AuthFooterLink', () => {
  it('com href: link para a página', () => {
    render(<AuthFooterLink prompt="Já tem conta?" label="Entrar" href="/x" />)
    expect(screen.getByText('Já tem conta?')).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/x')
  })

  it('com onClick: botão com cara de link', () => {
    const onClick = vi.fn()
    render(
      <AuthFooterLink
        prompt="Não chegou?"
        label="Reenviar"
        onClick={onClick}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('com children: troca o link pelo conteúdo', () => {
    render(
      <AuthFooterLink prompt="Não chegou?">
        <span>Reenviar em 0:30</span>
      </AuthFooterLink>,
    )
    expect(screen.getByText('Reenviar em 0:30')).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
