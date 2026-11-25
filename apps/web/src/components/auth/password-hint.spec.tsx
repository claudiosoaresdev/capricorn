import { NextIntlClientProvider } from 'next-intl'

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import messages from '../../../messages/pt-BR.json'
import { PasswordHint } from './password-hint'

function renderHint(password: string) {
  return render(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      <PasswordHint id="hint" password={password} />
    </NextIntlClientProvider>,
  )
}

describe('PasswordHint', () => {
  it('o contador visível não é região viva (não anuncia cada tecla)', () => {
    renderHint('abc')
    const counter = screen.getByText('3 de 12 caracteres no mínimo')
    expect(counter.closest('[aria-live]')).toBeNull()
  })

  it('anuncia só quando chega ao mínimo', () => {
    const { rerender } = renderHint('abc')
    const live = screen.getByRole('status')
    expect(live.textContent).toBe('')

    rerender(
      <NextIntlClientProvider locale="pt-BR" messages={messages}>
        <PasswordHint id="hint" password="senha-bem-longa" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('status').textContent).toBe(
      'A senha já tem o mínimo de 12 caracteres.',
    )

    // mais teclas acima do mínimo não mudam o anúncio
    rerender(
      <NextIntlClientProvider locale="pt-BR" messages={messages}>
        <PasswordHint id="hint" password="senha-bem-longa-mesmo" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('status').textContent).toBe(
      'A senha já tem o mínimo de 12 caracteres.',
    )
  })
})
