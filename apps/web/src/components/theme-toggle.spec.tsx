import { NextIntlClientProvider } from 'next-intl'

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import messages from '../../messages/en.json'
import { ThemeToggle } from './theme-toggle'

describe('ThemeToggle', () => {
  it('renderiza o botão com rótulo traduzido', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ThemeToggle />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('button', { name: 'Change theme' })).toBeDefined()
  })
})
